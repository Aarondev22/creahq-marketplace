import { evaluateListingLifecycle, evaluateShopCodeLifecycle, inactivityReference } from "@/lib/lifecycle-rules";
import { isProActive } from "@/lib/shopTheme";
import { normalizeStorageAddonSteps } from "@/lib/listing-limits";
import { pauseListingsOverStorageQuota } from "@/lib/storage-limit-pause.server";
import { isStripeSubscriptionEnded } from "@/lib/storage-addon-rules";
import { processModerationWarnings } from "@/lib/moderation-enforcement.server";
import { shouldNotifyPresave } from "@/lib/scheduled-publish-rules";
import { shouldAutoCompleteServiceOrder, shouldReleaseServiceEscrow, type ServiceOrderStatus } from "@/lib/service-rules";

export type LifecycleJobSummary = {
  ranAt: string;
  pausedInactiveListings: number;
  deletedUnusedListings: number;
  expiredProAccounts: number;
  pausedByStorageLimit: number;
  pausedShopCodes: number;
  deletedPausedShopCodes: number;
  blockedShops: number;
  resolvedShopWarnings: number;
  notifiedPresaves: number;
  autoCompletedServiceOrders: number;
  releasedServiceEscrows: number;
  errors: string[];
};

type AdminClient = {
  from: (table: string) => any;
};

const DAY_MS = 86_400_000;

/**
 * Täglicher Lebenszyklus-Job:
 * 1. Produkte mit >= 60 Tagen Inaktivität warnen (UI), ab 90 Tagen pausieren.
 * 2. Produkte ohne Verkauf nach 105 Tagen löschen (nur wenn bereits pausiert und nie verkauft).
 * 3. Abgelaufenes Pro beenden, Shop-Code pausieren, Add-on beenden und Produkte über
 *    dem neuen Kontingent pausieren (nie löschen).
 * 4. Pausierte Shop-Codes nach 90 Tagen löschen.
 * Produkte mit mindestens einem bezahlten Verkauf werden nie automatisch gelöscht.
 */
export async function runLifecycleJob(options: { now?: Date } = {}): Promise<LifecycleJobSummary> {
  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as unknown as AdminClient;
  const summary: LifecycleJobSummary = {
    ranAt: nowIso,
    pausedInactiveListings: 0,
    deletedUnusedListings: 0,
    expiredProAccounts: 0,
    pausedByStorageLimit: 0,
    pausedShopCodes: 0,
    deletedPausedShopCodes: 0,
    blockedShops: 0,
    resolvedShopWarnings: 0,
    notifiedPresaves: 0,
    autoCompletedServiceOrders: 0,
    releasedServiceEscrows: 0,
    errors: [],
  };

  // 1. Verkaufszahlen je Produkt (nur bezahlte/erfüllte Bestellungen).
  const salesByListing = new Map<string, number>();
  try {
    const { data: soldItems, error } = await admin
      .from("order_items")
      .select("listing_id,qty,orders!inner(status)")
      .in("orders.status", ["paid", "fulfilled"]);
    if (error) throw error;
    for (const item of (soldItems ?? []) as { listing_id: string; qty: number | null }[]) {
      salesByListing.set(item.listing_id, (salesByListing.get(item.listing_id) ?? 0) + Math.max(0, Number(item.qty) || 1));
    }
  } catch (error) {
    summary.errors.push(`sales: ${error instanceof Error ? error.message : String(error)}`);
  }

  // Zusätzlich jede Bestellzeile (auch unbezahlt) schützt vor automatischer Löschung.
  const referencedListingIds = new Set<string>();
  try {
    const { data: anyItems, error } = await admin.from("order_items").select("listing_id");
    if (error) throw error;
    for (const item of (anyItems ?? []) as { listing_id: string }[]) referencedListingIds.add(item.listing_id);
  } catch (error) {
    summary.errors.push(`order_refs: ${error instanceof Error ? error.message : String(error)}`);
  }

  // 2. Produkt-Lebenszyklus.
  let listingRows: {
    id: string;
    seller_id: string;
    status: string;
    moderation_note: string | null;
    created_at: string;
    lifecycle_reset_at: string | null;
  }[] = [];
  try {
    const { data, error } = await admin
      .from("listings")
      .select("id,seller_id,status,moderation_note,created_at,lifecycle_reset_at");
    if (error) throw error;
    listingRows = (data ?? []) as typeof listingRows;
  } catch (error) {
    summary.errors.push(`listings: ${error instanceof Error ? error.message : String(error)}`);
  }

  const deletionCandidates: string[] = [];
  for (const row of listingRows) {
    const salesCount = salesByListing.get(row.id) ?? 0;
    const lastActivity = inactivityReference({
      createdAt: row.created_at,
      lifecycleResetAt: row.lifecycle_reset_at,
    });
    const result = evaluateListingLifecycle({
      salesCount,
      lastActivityAt: lastActivity,
      status: row.status,
      now: nowMs,
    });
    const alreadyPaused = row.status !== "published";
    if (result.shouldPause && !alreadyPaused) {
      try {
        const update = {
          status: "draft",
          moderation_note: "inactivity",
          pause_reason: "inactivity",
        };
        const { error } = await admin
          .from("listings")
          .update(update)
          .eq("id", row.id)
          .eq("status", "published");
        if (error && /pause_reason/.test(error.message ?? "")) {
          const { error: fallbackError } = await admin
            .from("listings")
            .update({ status: "draft", moderation_note: "inactivity" })
            .eq("id", row.id)
            .eq("status", "published");
          if (fallbackError) throw fallbackError;
        } else if (error) {
          throw error;
        }
        summary.pausedInactiveListings += 1;
      } catch (error) {
        summary.errors.push(`pause:${row.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    // Löschung nur, wenn das Produkt bereits vorher pausiert war, nie verkauft wurde
    // und keine Bestellzeile darauf verweist.
    if (
      result.stage === "eligible_for_delete" &&
      result.canAutoDelete &&
      salesCount === 0 &&
      alreadyPaused &&
      !referencedListingIds.has(row.id)
    ) {
      deletionCandidates.push(row.id);
    }
  }

  for (const listingId of deletionCandidates) {
    try {
      if (salesByListing.get(listingId) || referencedListingIds.has(listingId)) continue;
      const { data: files } = await admin
        .from("listing_files")
        .select("file_path")
        .eq("listing_id", listingId);
      const paths = ((files ?? []) as { file_path: string | null }[])
        .map((file) => file.file_path)
        .filter((path): path is string => Boolean(path));
      if (paths.length) {
        const { error: removeError } = await supabaseAdmin.storage.from("listing-files").remove(paths);
        if (removeError) console.warn("[lifecycle-job] storage cleanup failed", removeError);
      }
      const { error } = await admin.from("listings").delete().eq("id", listingId);
      if (error) throw error;
      summary.deletedUnusedListings += 1;
    } catch (error) {
      summary.errors.push(`delete:${listingId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // 3. Pro-Ablauf / Nichtzahlung: Pro beenden, Add-on kündigen, Shop-Code pausieren,
  //    Produkte über dem Free-Kontingent pausieren (nie löschen).
  const stripeSecret = process.env["STRIPE_SECRET_KEY"];
  const cancelAddonSubscription = async (
    subscriptionId: string,
  ): Promise<{ canceled: boolean; error?: string }> => {
    if (!stripeSecret) return { canceled: false, error: "Stripe-Schlüssel fehlt" };
    try {
      const { default: Stripe } = await import("stripe");
      const stripe = new Stripe(stripeSecret);
      await stripe.subscriptions.cancel(subscriptionId);
      return { canceled: true };
    } catch (error) {
      console.warn("[lifecycle-job] addon cancel failed", error);
      return { canceled: false, error: error instanceof Error ? error.message : String(error) };
    }
  };
  const failedAddonCancelIds = new Set<string>();
  try {
    const { data: proRows, error } = await admin
      .from("profiles")
      .select("id,is_pro,pro_expires_at,extra_storage_steps,storage_addon_stripe_subscription_id,storage_addon_status,shop_theme,shop_code_paused_at")
      .eq("is_pro", true);
    if (error) throw error;
    for (const profile of (proRows ?? []) as {
      id: string;
      is_pro: boolean;
      pro_expires_at: string | null;
      extra_storage_steps: number | null;
      storage_addon_stripe_subscription_id: string | null;
      storage_addon_status: string | null;
      shop_theme: Record<string, unknown> | null;
      shop_code_paused_at: string | null;
    }[]) {
      if (isProActive(Boolean(profile.is_pro), profile.pro_expires_at, nowMs)) continue;
      try {
        let addonEnded = true;
        if (profile.storage_addon_stripe_subscription_id) {
          if (!isStripeSubscriptionEnded(profile.storage_addon_status)) {
            const cancelResult = await cancelAddonSubscription(profile.storage_addon_stripe_subscription_id);
            addonEnded = cancelResult.canceled;
            if (!addonEnded) {
              failedAddonCancelIds.add(profile.id);
              summary.errors.push(
                `addon_cancel:${profile.id}: ${cancelResult.error ?? "unbekannt"}`,
              );
            }
          }
        }
        const theme = (profile.shop_theme && typeof profile.shop_theme === "object" ? profile.shop_theme : {}) as Record<string, unknown>;
        const hasCode = Boolean(String(theme.customHtml ?? "").trim() || String(theme.customCss ?? "").trim());
        const update: Record<string, unknown> = {
          is_pro: false,
          extra_storage_steps: 0,
        };
        // Abo-ID nur leeren, wenn das Abo bei Stripe wirklich beendet ist.
        if (addonEnded) {
          update.storage_addon_status = "canceled";
          update.storage_addon_stripe_subscription_id = null;
        }
        if (hasCode && !profile.shop_code_paused_at) update.shop_code_paused_at = nowIso;
        const { error: updateError } = await admin.from("profiles").update(update).eq("id", profile.id);
        if (updateError) throw updateError;
        summary.expiredProAccounts += 1;
        if (hasCode && !profile.shop_code_paused_at) summary.pausedShopCodes += 1;
        const paused = await pauseListingsOverStorageQuota(profile.id, false, 0);
        summary.pausedByStorageLimit += paused.length;
      } catch (error) {
        summary.errors.push(`pro_expire:${profile.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } catch (error) {
    summary.errors.push(`pro_profiles: ${error instanceof Error ? error.message : String(error)}`);
  }

  // 3b. Offene Add-on-Kündigungen ohne aktives Pro erneut versuchen.
  try {
    const { data: retryRows, error } = await admin
      .from("profiles")
      .select("id,storage_addon_stripe_subscription_id,storage_addon_status")
      .eq("is_pro", false)
      .not("storage_addon_stripe_subscription_id", "is", null);
    if (error) throw error;
    for (const profile of (retryRows ?? []) as {
      id: string;
      storage_addon_stripe_subscription_id: string | null;
      storage_addon_status: string | null;
    }[]) {
      if (!profile.storage_addon_stripe_subscription_id) continue;
      if (failedAddonCancelIds.has(profile.id)) continue;
      if (!isStripeSubscriptionEnded(profile.storage_addon_status)) {
        const cancelResult = await cancelAddonSubscription(profile.storage_addon_stripe_subscription_id);
        if (!cancelResult.canceled) {
          summary.errors.push(
            `addon_cancel_retry:${profile.id}: ${cancelResult.error ?? "unbekannt"}`,
          );
          continue;
        }
      }
      const { error: clearError } = await admin
        .from("profiles")
        .update({ storage_addon_status: "canceled", storage_addon_stripe_subscription_id: null })
        .eq("id", profile.id);
      if (clearError) {
        summary.errors.push(
          `addon_cancel_retry:${profile.id}: ${clearError instanceof Error ? clearError.message : String(clearError)}`,
        );
      }
    }
  } catch (error) {
    summary.errors.push(`addon_retry: ${error instanceof Error ? error.message : String(error)}`);
  }

  // 4. Pausierte Shop-Codes nach 90 Tagen löschen (mit Vorwarnung ab Tag 85 in der UI).
  try {
    const { data: profiles, error } = await admin
      .from("profiles")
      .select("id,is_pro,pro_expires_at,shop_code_paused_at,shop_theme")
      .not("shop_code_paused_at", "is", null);
    if (error) throw error;
    for (const profile of (profiles ?? []) as {
      id: string;
      is_pro: boolean;
      pro_expires_at: string | null;
      shop_code_paused_at: string | null;
      shop_theme: Record<string, unknown> | null;
    }[]) {
      const theme = (profile.shop_theme && typeof profile.shop_theme === "object" ? profile.shop_theme : {}) as Record<string, unknown>;
      const hasCode = Boolean(String(theme.customHtml ?? "").trim() || String(theme.customCss ?? "").trim());
      if (!hasCode) {
        await admin.from("profiles").update({ shop_code_paused_at: null }).eq("id", profile.id).then(() => undefined, () => undefined);
        continue;
      }
      const state = evaluateShopCodeLifecycle({
        isPro: isProActive(Boolean(profile.is_pro), profile.pro_expires_at, nowMs),
        proExpiresAt: profile.pro_expires_at,
        shopCodePausedAt: profile.shop_code_paused_at,
        hasCode: true,
        now: nowMs,
      });
      if (state.stage === "eligible_for_delete" && state.canDelete) {
        try {
          const nextTheme = { ...theme };
          delete nextTheme.customHtml;
          delete nextTheme.customCss;
          const { error: clearError } = await admin
            .from("profiles")
            .update({ shop_theme: nextTheme, shop_code_paused_at: null })
            .eq("id", profile.id);
          if (clearError) throw clearError;
          summary.deletedPausedShopCodes += 1;
        } catch (error) {
          summary.errors.push(`shop_code:${profile.id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }
  } catch (error) {
    summary.errors.push(`shop_codes: ${error instanceof Error ? error.message : String(error)}`);
  }

  // 5. Abgelaufene Moderations-Warnungen: Shop-Inhalt geändert -> erledigt, sonst Shop sperren.
  try {
    const moderation = await processModerationWarnings(admin, now);
    summary.blockedShops += moderation.blockedShops;
    summary.resolvedShopWarnings += moderation.resolvedShopWarnings;
    summary.errors.push(...moderation.errors);
  } catch (error) {
    summary.errors.push(`moderation: ${error instanceof Error ? error.message : String(error)}`);
  }

  // 6. Geplante Drops (publish_at <= now): Pre-Save-Nutzer einmalig benachrichtigen.
  //    notified_at verhindert Doppelversand bei wiederholten Läufen.
  try {
    const { data: startedListings, error: startedError } = await admin
      .from("listings")
      .select("id,title,publish_at,pause_reason,paused_until")
      .not("publish_at", "is", null)
      .lte("publish_at", nowIso)
      .eq("status", "published")
      .eq("moderation_status", "approved");
    if (startedError) throw startedError;
    for (const listing of (startedListings ?? []) as {
      id: string;
      title: string;
      publish_at: string | null;
      pause_reason?: string | null;
      paused_until?: string | null;
    }[]) {
      const adminPaused =
        listing.pause_reason === "admin_paused" &&
        Boolean(listing.paused_until && Date.parse(listing.paused_until) > now.getTime());
      if (adminPaused) continue;
      try {
        const { data: presaves, error: presaveError } = await admin
          .from("listing_presaves")
          .select("id,user_id,listing_id,notified_at")
          .eq("listing_id", listing.id)
          .is("notified_at", null);
        if (presaveError) throw presaveError;
        const pending = ((presaves ?? []) as { id: string; user_id: string; listing_id: string; notified_at: string | null }[])
          .filter((row) => shouldNotifyPresave({ notifiedAt: row.notified_at, publishAt: listing.publish_at, now }));
        if (!pending.length) continue;
        // Atomar beanspruchen: notified_at setzen und nur die wirklich beanspruchten Zeilen benachrichtigen.
        const pendingIds = pending.map((row) => row.id);
        const { data: claimed, error: claimError } = await admin
          .from("listing_presaves")
          .update({ notified_at: nowIso })
          .in("id", pendingIds)
          .is("notified_at", null)
          .select("id,user_id");
        if (claimError) throw claimError;
        const claimedRows = (claimed ?? []) as { id: string; user_id: string }[];
        if (!claimedRows.length) continue;
        const recipients = [...new Set(claimedRows.map((row) => row.user_id))];
        const { error: notifyError } = await admin.from("notifications").insert(
          recipients.map((userId) => ({
            user_id: userId,
            category: "system",
            title: "Dein gemerktes Produkt ist jetzt da",
            body: `„${listing.title}“ ist jetzt gestartet.`,
            link: `/listing/${listing.id}`,
            meta: { listing_id: listing.id },
          })),
        );
        if (notifyError) {
          // Freigabe für den nächsten Lauf, damit niemand die Benachrichtigung verliert.
          await admin
            .from("listing_presaves")
            .update({ notified_at: null })
            .in("id", claimedRows.map((row) => row.id));
          throw notifyError;
        }
        summary.notifiedPresaves += recipients.length;
      } catch (error) {
        summary.errors.push(`presave:${listing.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } catch (error) {
    summary.errors.push(`presave_listings: ${error instanceof Error ? error.message : String(error)}`);
  }

  // 7. 10-Tage-Treuhand für Service-Aufträge: Nach Fristablauf ohne offene Meldung
  //    automatisch abnehmen (completed/fulfilled) und die Auszahlung freigeben.
  try {
    const { data: dueOrders, error: dueError } = await admin
      .from("service_orders")
      .select("id,order_id,buyer_id,seller_id,status,delivered_at,completed_at,escrow_released_at")
      .in("status", ["delivered", "completed"])
      .is("escrow_released_at", null);
    if (dueError) throw dueError;
    const rows = (dueOrders ?? []) as {
      id: string;
      order_id: string;
      buyer_id: string;
      seller_id: string;
      status: ServiceOrderStatus;
      delivered_at: string | null;
      completed_at: string | null;
      escrow_released_at: string | null;
    }[];
    const orderIds = [...new Set(rows.map((row) => row.order_id))];
    const disputedOrderIds = new Set<string>();
    if (orderIds.length) {
      const { data: openDisputes, error: disputeError } = await admin
        .from("disputes")
        .select("order_id")
        .in("order_id", orderIds)
        .in("status", ["open", "investigating"]);
      if (disputeError) throw disputeError;
      for (const dispute of (openDisputes ?? []) as { order_id: string }[]) {
        disputedOrderIds.add(dispute.order_id);
      }
    }
    for (const row of rows) {
      const hasOpenDispute = disputedOrderIds.has(row.order_id);
      try {
        const autoComplete = shouldAutoCompleteServiceOrder({
          status: row.status,
          deliveredAt: row.delivered_at,
          escrowReleasedAt: row.escrow_released_at,
          hasOpenDispute,
          now: nowMs,
        });
        const releaseEscrow = !autoComplete && shouldReleaseServiceEscrow({
          status: row.status,
          deliveredAt: row.delivered_at,
          completedAt: row.completed_at,
          escrowReleasedAt: row.escrow_released_at,
          hasOpenDispute,
          now: nowMs,
        });
        if (!autoComplete && !releaseEscrow) continue;

        const update = autoComplete
          ? { status: "completed", completed_at: nowIso, escrow_released_at: nowIso, updated_at: nowIso }
          : { escrow_released_at: nowIso, updated_at: nowIso };
        const { data: claimed, error: updateError } = await admin
          .from("service_orders")
          .update(update)
          .eq("id", row.id)
          .eq("status", row.status)
          .is("escrow_released_at", null)
          .select("id");
        if (updateError) throw updateError;
        if (!((claimed ?? []) as { id: string }[]).length) continue;

        if (autoComplete) {
          summary.autoCompletedServiceOrders += 1;
          const { error: eventError } = await admin.from("service_order_events").insert({
            service_order_id: row.id,
            actor_id: null,
            event_type: "completed",
            body: "Automatische Abnahme nach Ablauf der 10-Tage-Treuhand. Die Auszahlung wird freigegeben.",
          });
          if (eventError) throw eventError;
          const { data: siblings, error: siblingsError } = await admin
            .from("service_orders")
            .select("id,status")
            .eq("order_id", row.order_id);
          if (siblingsError) throw siblingsError;
          const stillOpen = ((siblings ?? []) as { status: string }[]).some(
            (sibling) => sibling.status !== "completed" && sibling.status !== "cancelled",
          );
          if (!stillOpen) {
            const { error: orderError } = await admin
              .from("orders")
              .update({ status: "fulfilled" })
              .eq("id", row.order_id)
              .eq("status", "paid");
            if (orderError) throw orderError;
          }
        } else {
          summary.releasedServiceEscrows += 1;
          const { error: eventError } = await admin.from("service_order_events").insert({
            service_order_id: row.id,
            actor_id: null,
            event_type: "completed",
            body: "10-Tage-Treuhand abgelaufen. Die Auszahlung ist freigegeben.",
          });
          if (eventError) throw eventError;
        }
      } catch (error) {
        summary.errors.push(`service_escrow:${row.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } catch (error) {
    summary.errors.push(`service_orders: ${error instanceof Error ? error.message : String(error)}`);
  }

  return summary;
}

/** Prüft, ob ein Inaktivitäts-Hinweis (Tag 60) fällig ist; wird vom Job nur informativ genutzt. */
export function isLifecycleWarningDue(lastActivityAt: string, now = Date.now()): boolean {
  return now - Date.parse(lastActivityAt) >= 60 * DAY_MS;
}

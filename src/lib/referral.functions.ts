import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  REFERRAL_CODE_RE,
  countQualifyingReferralSales,
  isSelfReferral,
  normalizeReferralCode,
  referralFriendStatus,
  referralRewardDecision,
  type ReferralSale,
} from "@/lib/referral-rules";

async function adminDb() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

function randomReferralCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const body = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
  return `CR-${body}`;
}

async function ensureCodeForUser(userId: string): Promise<string> {
  const db = await adminDb();
  const { data: profile } = await db
    .from("profiles")
    .select("referral_code")
    .eq("id", userId)
    .maybeSingle();
  const existing = (profile as { referral_code?: string | null } | null)?.referral_code;
  if (existing) return existing;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomReferralCode();
    const { error } = await db
      .from("profiles")
      .update({ referral_code: code } as never)
      .eq("id", userId)
      .is("referral_code", null);
    if (!error) {
      const { data } = await db.from("profiles").select("referral_code").eq("id", userId).maybeSingle();
      const saved = (data as { referral_code?: string | null } | null)?.referral_code;
      if (saved) return saved;
    }
  }
  throw new Error("Empfehlungscode konnte nicht erstellt werden. Ist die neueste Migration angewendet?");
}

async function loadQualifyingSales(referrerId: string, refereeId: string): Promise<number> {
  const db = await adminDb();
  const { data: items, error: itemsError } = await db
    .from("order_items")
    .select("order_id,qty")
    .eq("seller_id", refereeId)
    .gt("unit_price_cents", 0)
    .limit(1000);
  if (itemsError || !items?.length) return 0;
  const orderIds = [...new Set((items as { order_id: string }[]).map((item) => item.order_id))];
  let orderRows: {
    id: string;
    buyer_id: string;
    buyer_ip?: string | null;
    buyer_card_fingerprint?: string | null;
  }[] = [];
  const withIdentity = await db
    .from("orders")
    .select("id,buyer_id,buyer_ip,buyer_card_fingerprint")
    .in("id", orderIds)
    .in("status", ["paid", "fulfilled"]);
  if (!withIdentity.error) {
    orderRows = (withIdentity.data ?? []) as typeof orderRows;
  } else {
    const basic = await db.from("orders").select("id,buyer_id").in("id", orderIds).in("status", ["paid", "fulfilled"]);
    orderRows = ((basic.data ?? []) as { id: string; buyer_id: string }[]).map((row) => ({
      ...row,
      buyer_ip: null,
      buyer_card_fingerprint: null,
    }));
  }
  const orderById = new Map(orderRows.map((order) => [order.id, order]));

  // Identitäten von Werber und Freund (Karten-Fingerprints und IPs) zum Abgleich.
  // So fallen auch Zweitaccounts mit derselben Karte oder IP auf.
  let identityOrders: { buyer_ip?: string | null; buyer_card_fingerprint?: string | null }[] = [];
  const identityResult = await db
    .from("orders")
    .select("buyer_ip,buyer_card_fingerprint")
    .in("buyer_id", [referrerId, refereeId])
    .limit(400);
  if (!identityResult.error) identityOrders = (identityResult.data ?? []) as typeof identityOrders;

  const sales: ReferralSale[] = [];
  for (const item of items as { order_id: string; qty: number }[]) {
    const order = orderById.get(item.order_id);
    if (!order) continue;
    sales.push({
      orderId: order.id,
      sellerId: refereeId,
      buyerId: order.buyer_id,
      qty: item.qty,
      cardFingerprint: order.buyer_card_fingerprint ?? null,
      buyerIp: order.buyer_ip ?? null,
    });
  }
  return countQualifyingReferralSales(sales, {
    referrerId,
    refereeId,
    referrerCardFingerprints: identityOrders.map((order) => order.buyer_card_fingerprint).filter((v): v is string => Boolean(v)),
    referrerIps: identityOrders.map((order) => order.buyer_ip).filter((v): v is string => Boolean(v)),
  });
}

export type ReferralFriend = {
  refereeId: string;
  name: string;
  handle: string | null;
  qualifyingSales: number;
  proPurchased: boolean;
  rewardGranted: boolean;
  statusLabel: string;
};

export type ReferralOverview = {
  code: string;
  invitedCount: number;
  rewardedCount: number;
  friends: ReferralFriend[];
};

/** Persönlichen Empfehlungscode holen oder anlegen. */
export const ensureMyReferralCode = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ code: string }> => {
    return { code: await ensureCodeForUser(context.userId) };
  });

/** Empfehlungscode bei der Registrierung einlösen (nur Eintrag, kein Pro-Bonus). */
export const claimReferral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { code: unknown }) => ({ code: normalizeReferralCode(d?.code) }))
  .handler(async ({ data, context }): Promise<{ ok: boolean; message?: string }> => {
    if (!REFERRAL_CODE_RE.test(data.code)) return { ok: false, message: "Empfehlungscode ungültig." };
    const db = await adminDb();
    const { data: referrer, error: referrerError } = await db
      .from("profiles")
      .select("id")
      .ilike("referral_code", data.code)
      .maybeSingle();
    if (referrerError || !referrer) return { ok: false, message: "Empfehlungscode nicht gefunden." };
    const referrerId = (referrer as { id: string }).id;
    if (isSelfReferral(referrerId, context.userId)) return { ok: false, message: "Du kannst dich nicht selbst einladen." };
    const { error } = await db.from("referrals").insert({
      referrer_id: referrerId,
      referee_id: context.userId,
      code: data.code,
    } as never);
    if (error) {
      if (error.code === "23505") return { ok: true };
      if (error.code === "23514") return { ok: false, message: "Ungültige Empfehlung." };
      console.warn("Referral claim failed.", error);
      return { ok: false, message: "Empfehlung konnte nicht gespeichert werden." };
    }
    return { ok: true };
  });

/**
 * Dashboard-Übersicht „Freunde einladen“. Zählt qualifizierende Verkäufe
 * serverseitig, schreibt den Bonus atomar gut (maximal einmal pro Freund).
 */
export const fetchReferralOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ReferralOverview> => {
    const code = await ensureCodeForUser(context.userId);
    const db = await adminDb();
    const { data: referralRows, error } = await db
      .from("referrals")
      .select("id,referee_id,qualifying_sales,pro_purchased,reward_granted_at,reward_reason")
      .eq("referrer_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error("Empfehlungen konnten nicht geladen werden. Ist die neueste Migration angewendet?");
    const rows = (referralRows ?? []) as unknown as {
      id: string;
      referee_id: string;
      qualifying_sales: number;
      pro_purchased: boolean;
      reward_granted_at: string | null;
      reward_reason: string | null;
    }[];
    const refereeIds = rows.map((row) => row.referee_id);
    const profileById = new Map<string, { display_name: string | null; handle: string | null }>();
    if (refereeIds.length) {
      const profilesResult = await db
        .from("profiles")
        .select("id,display_name,handle")
        .in("id", refereeIds);
      for (const profile of (profilesResult.data ?? []) as unknown as {
        id: string;
        display_name: string | null;
        handle: string | null;
      }[]) {
        profileById.set(profile.id, { display_name: profile.display_name, handle: profile.handle });
      }
    }

    const friends: ReferralFriend[] = [];
    let rewardedCount = 0;
    for (const row of rows) {
      const profile = profileById.get(row.referee_id);
      const qualifyingSales = await loadQualifyingSales(context.userId, row.referee_id);
      // Nur ein echt bezahlter Pro-Kauf zählt. Geschenke, Aktionscodes und
      // Admin-Freischaltungen setzen dieses Flag nicht; derzeit gibt es keinen
      // direkten Pro-Checkout, also bleibt es bis dahin false.
      const proPurchased = Boolean(row.pro_purchased);
      let rewardGranted = Boolean(row.reward_granted_at);
      const decision = referralRewardDecision({ qualifyingSales, proPurchased, rewardGranted });
      if (decision.eligible && decision.reason) {
        const { data: granted, error: grantError } = await db.rpc("grant_referral_bonus", {
          _referee: row.referee_id,
          _reason: decision.reason,
        });
        if (!grantError && granted === true) rewardGranted = true;
      }
      if (rewardGranted) rewardedCount += 1;
      await db
        .from("referrals")
        .update({
          qualifying_sales: qualifyingSales,
          pro_purchased: proPurchased,
          status: rewardGranted ? "rewarded" : proPurchased ? "pro" : qualifyingSales > 0 ? "selling" : "signed_up",
          updated_at: new Date().toISOString(),
        } as never)
        .eq("id", row.id);
      friends.push({
        refereeId: row.referee_id,
        name: profile?.display_name || (profile?.handle ? `@${profile.handle}` : "Freund:in"),
        handle: profile?.handle ?? null,
        qualifyingSales,
        proPurchased,
        rewardGranted,
        statusLabel: referralFriendStatus({
          rewardGranted,
          rewardReason: rewardGranted ? row.reward_reason ?? (proPurchased ? "pro" : "sales") : null,
          proPurchased,
          qualifyingSales,
        }),
      });
    }
    return { code, invitedCount: rows.length, rewardedCount, friends };
  });

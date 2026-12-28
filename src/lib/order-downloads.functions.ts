import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { generateLicenseKey } from "@/lib/license-keys";
import { normalizeLicenseType, priceForLicense } from "@/lib/license-pricing";

async function assertActiveBuyer(supabase: SupabaseClient<Database>, userId: string) {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("banned,suspended_until")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error("Dein Kontostatus konnte nicht geprüft werden.");
  if (
    !profile ||
    profile.banned ||
    (profile.suspended_until && new Date(profile.suspended_until) > new Date())
  ) {
    throw new Error("Dein Konto ist derzeit pausiert oder gesperrt.");
  }
}

export type OrderDownload = {
  id: string;
  listing_id: string;
  file_name: string;
};

export function isSubscriptionDownloadActive(
  status: string,
  periodEnd: string | null,
  now = Date.now(),
) {
  return (
    ["active", "trialing", "past_due"].includes(status) &&
    periodEnd !== null &&
    Date.parse(periodEnd) > now
  );
}

async function assertSubscriptionDownloadActive(
  supabase: SupabaseClient<Database>,
  subscriptionId: string | null,
) {
  if (!subscriptionId) return true;
  const { data: subscription, error } = await supabase
    .from("listing_subscriptions")
    .select("status,current_period_end")
    .eq("id", subscriptionId)
    .maybeSingle();
  if (error) throw new Error("Der Abo-Zugriff konnte nicht geprüft werden.");
  return Boolean(
    subscription &&
      isSubscriptionDownloadActive(subscription.status, subscription.current_period_end),
  );
}

export async function createSignedDownloadUrl(
  sign: (
    path: string,
    expiresIn: number,
    options: { download: string },
  ) => Promise<{ data: { signedUrl: string } | null; error: unknown | null }>,
  filePath: string,
  fileName: string,
) {
  const { data: signed, error } = await sign(filePath, 300, { download: fileName });
  if (error || !signed) throw new Error("Download-Link konnte nicht erstellt werden.");
  return signed.signedUrl;
}

export const createFreeOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { listingId: string; licenseType?: string }) => ({
    listingId: String(d?.listingId ?? ""),
    licenseType: normalizeLicenseType(d?.licenseType),
  }))
  .handler(async ({ data, context }) => {
    await assertActiveBuyer(context.supabase, context.userId);
    const { data: listing, error } = await context.supabase
      .from("listings")
      .select("id,seller_id,title,price_cents,status,moderation_status,kind,has_commercial_license,commercial_price_cents,generates_license_key")
      .eq("id", data.listingId)
      .eq("status", "published")
      .eq("moderation_status", "approved")
      .maybeSingle();
    if (error) throw new Error("Produkt konnte nicht geprüft werden.");
    if (!listing || listing.kind !== "digital") {
      throw new Error("Dieses Produkt ist kein kostenloses digitales Produkt.");
    }
    const unitPrice = priceForLicense({
      basePriceCents: listing.price_cents,
      licenseType: data.licenseType,
      hasCommercialLicense: listing.has_commercial_license,
      commercialPriceCents: listing.commercial_price_cents,
    });
    if (unitPrice === null) throw new Error("Für dieses Produkt wird keine gewerbliche Lizenz angeboten.");
    if (unitPrice !== 0) {
      throw new Error("Dieses Produkt ist mit dieser Lizenz kostenpflichtig.");
    }
    if (listing.seller_id === context.userId) {
      throw new Error("Du kannst dein eigenes Produkt nicht kostenlos erwerben.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .insert({
        buyer_id: context.userId,
        total_cents: 0,
        shipping_cents: 0,
        currency: "eur",
        status: "pending",
      })
      .select("id")
      .single();
    if (orderError || !order) throw new Error(orderError?.message ?? "Kostenlose Bestellung konnte nicht angelegt werden.");

    const { error: itemError } = await supabaseAdmin.from("order_items").insert({
      order_id: order.id,
      listing_id: listing.id,
      seller_id: listing.seller_id,
      unit_price_cents: 0,
      shipping_cents: 0,
      qty: 1,
      title_snapshot: listing.title,
      license_type: data.licenseType,
      license_key: listing.generates_license_key ? generateLicenseKey() : null,
    });
    if (itemError) {
      const { error: cancelError } = await supabaseAdmin
        .from("orders")
        .update({ status: "cancelled" })
        .eq("id", order.id)
        .eq("status", "pending");
      if (cancelError) console.error("[free-order] unable to cancel order without items", cancelError);
      throw new Error("Download-Berechtigung konnte nicht angelegt werden.");
    }

    const { data: completed, error: completionError } = await supabaseAdmin.rpc(
      "complete_free_checkout",
      { _order_id: order.id },
    );
    if (completionError || completed !== true) {
      if (completionError) console.error("[free-order] unable to complete order", completionError);
      const { error: cancelError } = await supabaseAdmin
        .from("orders")
        .update({ status: "cancelled" })
        .eq("id", order.id)
        .eq("status", "pending");
      if (cancelError) console.error("[free-order] unable to cancel incomplete order", cancelError);
      throw new Error("Die kostenlose Bestellung konnte nicht abgeschlossen werden.");
    }
    return { orderId: order.id };
  });

export const fetchOrderDownloads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orderId: string }) => ({ orderId: String(d?.orderId ?? "") }))
  .handler(async ({ data, context }): Promise<OrderDownload[]> => {
    await assertActiveBuyer(context.supabase, context.userId);

    const { data: order, error: orderError } = await context.supabase
      .from("orders")
      .select("id,status,listing_subscription_id")
      .eq("id", data.orderId)
      .eq("buyer_id", context.userId)
      .maybeSingle();
    if (orderError) throw new Error("Bestellung konnte nicht geprüft werden.");
    if (!order || (order.status !== "paid" && order.status !== "fulfilled")) return [];
    if (!(await assertSubscriptionDownloadActive(context.supabase, order.listing_subscription_id))) return [];

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: items, error: itemsError } = await supabaseAdmin
      .from("order_items")
      .select("listing_id")
      .eq("order_id", order.id);
    if (itemsError) throw new Error("Bestellte Produkte konnten nicht geladen werden.");

    const listingIds = [...new Set((items ?? []).map((item) => item.listing_id))];
    if (!listingIds.length) return [];

    const { data: files, error: filesError } = await supabaseAdmin
      .from("listing_files")
      .select("id,listing_id,file_name")
      .in("listing_id", listingIds);
    if (filesError) throw new Error("Download-Dateien konnten nicht geladen werden.");
    const external: OrderDownload[] = [];
    type ExternalRow = {
      id: string;
      external_download_url?: string | null;
      external_download_provider?: string | null;
    };
    let externalRows: ExternalRow[] = [];
    const primaryExternal = await supabaseAdmin
      .from("listings")
      .select("id,external_download_url,external_download_provider")
      .in("id", listingIds);
    if (!primaryExternal.error) {
      externalRows = (primaryExternal.data ?? []) as unknown as ExternalRow[];
    } else {
      const fallbackExternal = await supabaseAdmin
        .from("listings")
        .select("id,external_download_url")
        .in("id", listingIds);
      externalRows = (fallbackExternal.data ?? []) as unknown as ExternalRow[];
    }
    for (const row of externalRows) {
      if (row.external_download_url) {
        const provider = row.external_download_provider === "google_drive" ? "Google Drive" : "GitHub";
        external.push({ id: `external:${row.id}`, listing_id: row.id, file_name: `Externer Download (${provider})` });
      }
    }
    return [...(files ?? []), ...external];
  });

export const createOrderDownloadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orderId: string; fileId: string }) => ({
    orderId: String(d?.orderId ?? ""),
    fileId: String(d?.fileId ?? ""),
  }))
  .handler(async ({ data, context }) => {
    await assertActiveBuyer(context.supabase, context.userId);

    const { data: order, error: orderError } = await context.supabase
      .from("orders")
      .select("id,status,listing_subscription_id")
      .eq("id", data.orderId)
      .eq("buyer_id", context.userId)
      .maybeSingle();
    if (orderError) throw new Error("Bestellung konnte nicht geprüft werden.");
    if (!order || (order.status !== "paid" && order.status !== "fulfilled")) {
      throw new Error("Downloads sind erst nach bestätigter Zahlung verfügbar.");
    }
    if (!(await assertSubscriptionDownloadActive(context.supabase, order.listing_subscription_id))) {
      throw new Error("Der Download ist nur während eines aktiven Abonnements verfügbar.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: items, error: itemsError } = await supabaseAdmin
      .from("order_items")
      .select("listing_id")
      .eq("order_id", order.id);
    if (itemsError) throw new Error("Bestellte Produkte konnten nicht geprüft werden.");
    const listingIds = new Set((items ?? []).map((item) => item.listing_id));
    if (!listingIds.size) throw new Error("Diese Datei gehört nicht zu deiner Bestellung.");

    if (data.fileId.startsWith("external:")) {
      const listingId = data.fileId.slice("external:".length);
      if (!listingIds.has(listingId)) throw new Error("Dieser Link gehört nicht zu deiner Bestellung.");
      const { data: listing, error: listingError } = await supabaseAdmin
        .from("listings")
        .select("external_download_url")
        .eq("id", listingId)
        .maybeSingle();
      if (listingError) throw new Error("Externer Download-Link konnte nicht geladen werden.");
      const externalUrl = (listing as { external_download_url?: string | null } | null)?.external_download_url;
      if (!externalUrl || !/^https:\/\//i.test(externalUrl)) {
        throw new Error("Für dieses Produkt ist kein gültiger externer Link hinterlegt.");
      }
      return { url: externalUrl };
    }

    const { data: file, error: fileError } = await supabaseAdmin
      .from("listing_files")
      .select("listing_id,seller_id,file_path,file_name")
      .eq("id", data.fileId)
      .maybeSingle();
    if (fileError) throw new Error("Download-Datei konnte nicht geprüft werden.");
    if (
      !file ||
      !listingIds.has(file.listing_id) ||
      !file.file_path.startsWith(`${file.seller_id}/`)
    ) {
      throw new Error("Diese Datei gehört nicht zu deiner Bestellung.");
    }

    const url = await createSignedDownloadUrl(
      (path, expiresIn, options) =>
        supabaseAdmin.storage.from("listing-files").createSignedUrl(path, expiresIn, options),
      file.file_path,
      file.file_name,
    );
    return { url };
  });

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isProActive } from "@/lib/shopTheme";
import { normalizeLicenseType, type LicenseType } from "@/lib/license-pricing";
import { isSubscriptionDownloadActive } from "@/lib/order-downloads.functions";

export type MyOrderItemFile = {
  id: string;
  listing_id: string;
  file_name: string;
  size_bytes: number | null;
};

export type MyOrderItemSeller = {
  id: string;
  handle: string | null;
  display_name: string | null;
  is_verified: boolean;
  is_pro: boolean;
};

export type MyOrderItem = {
  id: string;
  listing_id: string;
  title: string;
  cover_url: string | null;
  unit_price_cents: number;
  qty: number;
  seller_id: string;
  license_type: LicenseType;
  license_key: string | null;
  tip_cents: number;
  seller: MyOrderItemSeller | null;
  files: MyOrderItemFile[];
  external_download_url: string | null;
  external_download_provider: string | null;
};

export type MyOrderDetail = {
  id: string;
  total_cents: number;
  shipping_cents: number;
  discount_cents: number;
  shop_credit_cents: number;
  currency: string;
  status: string;
  created_at: string;
  invoice_number: string | null;
  items: MyOrderItem[];
  shipments: { order_id: string; carrier: string; tracking_number: string; status: string; shipped_at: string }[];
};

export const ORDER_STATUS_LABEL: Record<string, string> = {
  pending: "Zahlung offen",
  paid: "Bezahlt",
  fulfilled: "Abgeschlossen",
  cancelled: "Storniert",
  refunded: "Erstattet",
};

export const fetchMyOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MyOrderDetail[]> => {
    const { data: orders, error } = await context.supabase
      .from("orders")
      .select("id,total_cents,shipping_cents,discount_cents,shop_credit_cents,currency,status,created_at,listing_subscription_id,invoice_number")
      .eq("buyer_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error("Bestellungen konnten nicht geladen werden.");
    if (!orders || orders.length === 0) return [];

    const orderIds = orders.map((order) => order.id);
    const subscriptionIds = [
      ...new Set(orders.map((order) => order.listing_subscription_id).filter((id): id is string => Boolean(id))),
    ];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [itemsResult, shipmentsResult, subscriptionsResult] = await Promise.all([
      supabaseAdmin.from("order_items").select("*").in("order_id", orderIds),
      context.supabase
        .from("shipments")
        .select("order_id,carrier,tracking_number,status,shipped_at")
        .in("order_id", orderIds),
      subscriptionIds.length
        ? context.supabase
            .from("listing_subscriptions")
            .select("id,status,current_period_end")
            .in("id", subscriptionIds)
        : Promise.resolve({ data: [] as { id: string; status: string; current_period_end: string | null }[], error: null }),
    ]);

    if (itemsResult.error) throw new Error("Bestellte Produkte konnten nicht geladen werden.");
    if (shipmentsResult.error) throw new Error("Sendungen konnten nicht geladen werden.");

    const rawItems = (itemsResult.data ?? []) as unknown as {
      id: string;
      order_id: string;
      listing_id: string;
      seller_id: string;
      unit_price_cents: number;
      qty: number;
      title_snapshot: string | null;
      license_type?: string | null;
      license_key?: string | null;
      tip_cents?: number | null;
    }[];
    const listingIds = [...new Set(rawItems.map((item) => item.listing_id))];
    const sellerIds = [...new Set(rawItems.map((item) => item.seller_id))];

    let listingsResult: {
      data: { id: string; title: string; cover_url: string | null; external_download_url?: string | null; external_download_provider?: string | null }[] | null;
      error: unknown;
    } = listingIds.length
      ? await supabaseAdmin
          .from("listings")
          .select("id,title,cover_url,external_download_url,external_download_provider")
          .in("id", listingIds)
      : { data: [], error: null };
    if (listingsResult.error && listingIds.length) {
      listingsResult = await supabaseAdmin.from("listings").select("id,title,cover_url").in("id", listingIds);
    }
    const [, sellersResult, filesResult] = await Promise.all([
      Promise.resolve(null),
      sellerIds.length
        ? supabaseAdmin
            .from("profiles")
            .select("id,handle,display_name,is_verified,is_pro,pro_expires_at")
            .in("id", sellerIds)
        : Promise.resolve({
            data: [] as {
              id: string;
              handle: string | null;
              display_name: string | null;
              is_verified: boolean;
              is_pro: boolean;
              pro_expires_at: string | null;
            }[],
            error: null,
          }),
      listingIds.length
        ? supabaseAdmin
            .from("listing_files")
            .select("id,listing_id,file_name,size_bytes")
            .in("listing_id", listingIds)
        : Promise.resolve({ data: [] as MyOrderItemFile[], error: null }),
    ]);

    if (listingsResult.error) console.warn("Order listings unavailable; using title snapshots.", listingsResult.error);
    if (sellersResult.error) console.warn("Order seller profiles unavailable.", sellersResult.error);
    if (filesResult.error) console.warn("Order download files unavailable.", filesResult.error);
    const listingById = new Map((listingsResult.data ?? []).map((listing) => [listing.id, listing]));
    const sellerById = new Map(
      (sellersResult.data ?? []).map((seller) => [
        seller.id,
        {
          id: seller.id,
          handle: seller.handle,
          display_name: seller.display_name,
          is_verified: Boolean(seller.is_verified),
          is_pro: isProActive(seller.is_pro, seller.pro_expires_at),
        } satisfies MyOrderItemSeller,
      ]),
    );
    const subscriptionById = new Map(
      ((subscriptionsResult.data ?? []) as { id: string; status: string; current_period_end: string | null }[]).map(
        (subscription) => [subscription.id, subscription],
      ),
    );
    const filesByListing = new Map<string, MyOrderItemFile[]>();
    for (const file of (filesResult.data ?? []) as MyOrderItemFile[]) {
      const list = filesByListing.get(file.listing_id) ?? [];
      list.push(file);
      filesByListing.set(file.listing_id, list);
    }

    return orders.map((order) => {
      const subscription = order.listing_subscription_id
        ? subscriptionById.get(order.listing_subscription_id)
        : null;
      const downloadsAllowed =
        (order.status === "paid" || order.status === "fulfilled") &&
        (!order.listing_subscription_id ||
          Boolean(subscription && isSubscriptionDownloadActive(subscription.status, subscription.current_period_end)));
      const items = rawItems
        .filter((item) => item.order_id === order.id)
        .map((item): MyOrderItem => {
          const listing = listingById.get(item.listing_id);
          return {
            id: item.id,
            listing_id: item.listing_id,
            title: listing?.title ?? item.title_snapshot ?? "Unbekanntes Produkt",
            cover_url: listing?.cover_url ?? null,
            unit_price_cents: item.unit_price_cents,
            qty: item.qty,
            seller_id: item.seller_id,
            license_type: normalizeLicenseType(item.license_type),
            license_key: order.status === "paid" || order.status === "fulfilled" ? (item.license_key ?? null) : null,
            tip_cents: item.tip_cents ?? 0,
            seller: sellerById.get(item.seller_id) ?? null,
            files: downloadsAllowed ? (filesByListing.get(item.listing_id) ?? []) : [],
            external_download_url: downloadsAllowed ? (listing?.external_download_url ?? null) : null,
            external_download_provider: downloadsAllowed ? (listing?.external_download_provider ?? null) : null,
          };
        });
      return {
        id: order.id,
        total_cents: order.total_cents,
        shipping_cents: order.shipping_cents,
        discount_cents: order.discount_cents,
        shop_credit_cents: order.shop_credit_cents,
        currency: order.currency,
        status: order.status,
        created_at: order.created_at,
        invoice_number: (order as { invoice_number?: string | null }).invoice_number ?? null,
        items,
        shipments: (shipmentsResult.data ?? []).filter((shipment) => shipment.order_id === order.id),
      };
    });
  });

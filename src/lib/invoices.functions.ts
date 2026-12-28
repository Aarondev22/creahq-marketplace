import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { feeCents } from "@/lib/fees";
import { isProActive } from "@/lib/shopTheme";
import { normalizePlatformTaxMode, type PlatformTaxMode } from "@/lib/tax-rules";
import type { ReceiptOrder } from "@/lib/receipt";
import { normalizeLicenseType } from "@/lib/license-pricing";

export type MyMonthlyInvoice = {
  id: string;
  invoiceNumber: string;
  year: number;
  month: number;
  commissionCents: number;
  tipFeeCents: number;
  proSubscriptionCents: number;
  totalCents: number;
};

export type MyPurchaseReceipt = {
  order: ReceiptOrder;
  sellerName: string | null;
  sellerAddress: string | null;
  platformTaxMode: PlatformTaxMode;
};

export type MyInvoicesData = {
  monthly: MyMonthlyInvoice[];
  receipts: MyPurchaseReceipt[];
  sellerName: string | null;
  sellerAddress: string | null;
  platformTaxMode: PlatformTaxMode;
};

export const fetchMyInvoices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MyInvoicesData> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: profile }, settingsResult] = await Promise.all([
      context.supabase
        .from("profiles")
        .select("display_name,payout_name,payout_address,is_pro,pro_expires_at")
        .eq("id", context.userId)
        .maybeSingle(),
      supabaseAdmin.from("platform_settings").select("platform_tax_mode").eq("id", 1).maybeSingle(),
    ]);
    const profileRow = (profile ?? {}) as unknown as {
      display_name?: string | null;
      payout_name?: string | null;
      payout_address?: string | null;
      is_pro?: boolean;
      pro_expires_at?: string | null;
    };
    const platformTaxMode = normalizePlatformTaxMode(
      (settingsResult.data as { platform_tax_mode?: unknown } | null)?.platform_tax_mode,
    );
    const sellerName = profileRow.payout_name || profileRow.display_name || "Creator";
    const sellerAddress = profileRow.payout_address || null;
    const isPro = isProActive(Boolean(profileRow.is_pro), profileRow.pro_expires_at ?? null);

    const { data: items } = await supabaseAdmin
      .from("order_items")
      .select("id,order_id,unit_price_cents,qty,platform_fee_cents,platform_tip_cents,created_at")
      .eq("seller_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(3000);
    const sellerOrderIds = [...new Set(((items ?? []) as { order_id: string }[]).map((item) => item.order_id))];
    let orders: unknown[] = [];
    if (sellerOrderIds.length) {
      const ordersResult = await supabaseAdmin
        .from("orders")
        .select("id,status,created_at,total_cents,shipping_cents,discount_cents,shop_credit_cents,invoice_number")
        .in("id", sellerOrderIds.slice(0, 1000));
      orders = ordersResult.data ?? [];
    }
    const paidOrders = new Map(
      (orders as {
        id: string;
        status: string;
        created_at: string;
        total_cents: number;
        shipping_cents: number;
        discount_cents: number;
        shop_credit_cents: number;
        invoice_number: string | null;
      }[])
        .filter((order) => order.status === "paid" || order.status === "fulfilled")
        .map((order) => [order.id, order]),
    );
    const sellerItems = ((items ?? []) as unknown as {
      id: string;
      order_id: string;
      unit_price_cents: number;
      qty: number;
      platform_fee_cents: number | null;
      platform_tip_cents: number | null;
      created_at: string;
    }[]).filter((item) => paidOrders.has(item.order_id));

    // Pro wird derzeit nicht direkt verkauft (kein Pro-Checkout). Deshalb
    // enthält die Monatsrechnung keine Pro-Abo-Position; Geschenk- und
    // Code-Pro zählen nicht als bezahlte Leistung.
    const monthBuckets = new Map<string, { year: number; month: number; commission: number; tipFee: number }>();
    for (const item of sellerItems) {
      const date = new Date(item.created_at);
      const year = date.getFullYear();
      const month = date.getMonth() + 1;
      const key = `${year}-${month}`;
      const bucket = monthBuckets.get(key) ?? { year, month, commission: 0, tipFee: 0 };
      bucket.commission += item.platform_fee_cents ?? feeCents(item.unit_price_cents, isPro, "digital") * item.qty;
      bucket.tipFee += item.platform_tip_cents ?? 0;
      monthBuckets.set(key, bucket);
    }

    const monthly: MyMonthlyInvoice[] = [];
    for (const bucket of monthBuckets.values()) {
      const total = bucket.commission + bucket.tipFee;
      if (total <= 0) continue;
      let { data: existing, error: existingError } = await supabaseAdmin
        .from("monthly_commission_invoices")
        .select("id,invoice_number,year,month,commission_cents,tip_fee_cents,pro_subscription_cents,total_cents")
        .eq("seller_id", context.userId)
        .eq("year", bucket.year)
        .eq("month", bucket.month)
        .maybeSingle();
      if (existingError) continue;
      if (!existing) {
        const inserted = await supabaseAdmin
          .from("monthly_commission_invoices")
          .insert({
            seller_id: context.userId,
            year: bucket.year,
            month: bucket.month,
            commission_cents: bucket.commission,
            tip_fee_cents: bucket.tipFee,
            protection_cents: 0,
            pro_subscription_cents: 0,
            total_cents: total,
          } as never)
          .select("id,invoice_number,year,month,commission_cents,tip_fee_cents,pro_subscription_cents,total_cents")
          .single();
        if (inserted.error) {
          const retry = await supabaseAdmin
            .from("monthly_commission_invoices")
            .select("id,invoice_number,year,month,commission_cents,tip_fee_cents,pro_subscription_cents,total_cents")
            .eq("seller_id", context.userId)
            .eq("year", bucket.year)
            .eq("month", bucket.month)
            .maybeSingle();
          existing = retry.data;
        } else {
          existing = inserted.data;
        }
      }
      if (!existing) continue;
      const row = existing as unknown as {
        id: string;
        invoice_number: string;
        year: number;
        month: number;
        commission_cents: number;
        tip_fee_cents: number;
        pro_subscription_cents: number;
        total_cents: number;
      };
      monthly.push({
        id: row.id,
        invoiceNumber: row.invoice_number,
        year: row.year,
        month: row.month,
        commissionCents: row.commission_cents,
        tipFeeCents: row.tip_fee_cents,
        proSubscriptionCents: row.pro_subscription_cents,
        totalCents: row.total_cents,
      });
    }
    monthly.sort((a, b) => b.year - a.year || b.month - a.month);

    // Kaufbelege (Kopie beim Verkäufer) für die letzten Bestellungen mit eigenen Positionen.
    const itemsByOrder = new Map<string, typeof sellerItems>();
    for (const item of sellerItems) {
      const list = itemsByOrder.get(item.order_id) ?? [];
      list.push(item);
      itemsByOrder.set(item.order_id, list);
    }
    const receipts: MyPurchaseReceipt[] = [];
    for (const [orderId, list] of [...itemsByOrder.entries()].slice(0, 25)) {
      const order = paidOrders.get(orderId);
      if (!order) continue;
      const itemIds = list.map((item) => item.id);
      const { data: detailRows } = await supabaseAdmin
        .from("order_items")
        .select("id,title_snapshot,listing_id,unit_price_cents,qty,license_type,license_key,tip_cents")
        .in("id", itemIds);
      receipts.push({
        sellerName,
        sellerAddress,
        platformTaxMode,
        order: {
          id: order.id,
          created_at: order.created_at,
          status: order.status,
          total_cents: order.total_cents,
          shipping_cents: order.shipping_cents,
          discount_cents: order.discount_cents,
          shop_credit_cents: order.shop_credit_cents,
          invoice_number: order.invoice_number,
          items: ((detailRows ?? []) as unknown as {
            id: string;
            title_snapshot: string | null;
            listing_id: string;
            unit_price_cents: number;
            qty: number;
            license_type: string | null;
            license_key: string | null;
            tip_cents: number | null;
          }[]).map((row) => ({
            id: row.id,
            title: row.title_snapshot ?? "Produkt",
            qty: row.qty,
            unit_price_cents: row.unit_price_cents,
            license_type: normalizeLicenseType(row.license_type),
            license_key: row.license_key,
            tip_cents: row.tip_cents ?? 0,
          })),
        },
      });
    }

    return { monthly, receipts, sellerName, sellerAddress, platformTaxMode };
  });

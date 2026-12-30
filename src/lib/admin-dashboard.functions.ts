import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin, type AdminCtx } from "@/lib/admin.functions";
import { buyerProtectionFeeCents, feeCents } from "@/lib/fees";
import { escrowState } from "@/lib/escrow";
import { isProActive } from "@/lib/shopTheme";
import {
  isDac7Reportable,
  normalizePlatformTaxMode,
  normalizeSellerTaxStatus,
  type PlatformTaxMode,
} from "@/lib/tax-rules";

export type OperatorAppInterval = "monthly" | "yearly";

export type OperatorApp = {
  id: string;
  name: string;
  amountCents: number;
  interval: OperatorAppInterval;
  note: string;
};

export function sanitizeOperatorApps(value: unknown): OperatorApp[] {
  if (!Array.isArray(value)) return [];
  const result: OperatorApp[] = [];
  for (let index = 0; index < value.length && result.length < 100; index += 1) {
    const entry = value[index];
    if (!entry || typeof entry !== "object") continue;
    const raw = entry as Record<string, unknown>;
    const name = String(raw.name ?? "").trim().slice(0, 80);
    if (!name) continue;
    const amount = Number(raw.amountCents);
    if (!Number.isFinite(amount) || amount < 0) continue;
    const amountCents = Math.min(Math.round(amount), 100_000_000);
    const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim().slice(0, 64) : `app-${index + 1}`;
    result.push({
      id,
      name,
      amountCents,
      interval: raw.interval === "yearly" ? "yearly" : "monthly",
      note: String(raw.note ?? "").trim().slice(0, 240),
    });
  }
  return result;
}

export type OperatorOrderRow = {
  orderId: string;
  paidAt: string;
  grossCents: number;
  feeCents: number;
  protectionCents: number;
  buyerCountry: string | null;
};

export type OperatorDashboardData = {
  commissionCents: number;
  tipFeeCents: number;
  protectionCents: number;
  gmvCents: number;
  openEscrowCents: number;
  activeProCount: number;
  proSubscriptionCents: number;
  monthRevenueCents: number;
  monthPaymentVolumeCents: number;
  monthPayments: number;
  yearRevenueCents: number;
  yearPaymentVolumeCents: number;
  yearPayments: number;
  foundingYear: number | null;
  platformTaxMode: PlatformTaxMode;
  operatorApps: OperatorApp[];
  orders: OperatorOrderRow[];
};

function normalizeFoundingYear(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const year = Number(value);
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null;
}

type PaidOrder = {
  id: string;
  total_cents: number;
  created_at: string;
  paid_at: string | null;
  buyer_country?: string | null;
};

type OrderItemRow = {
  order_id: string;
  seller_id: string;
  listing_id: string;
  unit_price_cents: number;
  qty: number;
  shipping_cents: number;
  tip_cents: number;
  creator_tip_cents: number;
  platform_fee_cents: number | null;
  platform_tip_cents: number;
  payout_cents: number | null;
};

async function adminDb() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export const fetchOperatorDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<OperatorDashboardData> => {
    await assertAdmin(context as AdminCtx);
    const db = await adminDb();

    const { data: orderRows, error: ordersError } = await db
      .from("orders")
      .select("id,total_cents,created_at,paid_at,buyer_country")
      .in("status", ["paid", "fulfilled"])
      .order("created_at", { ascending: false })
      .limit(3000);
    if (ordersError) throw new Error("Bestellungen konnten nicht geladen werden.");
    const orders = (orderRows ?? []) as PaidOrder[];
    const orderIds = orders.map((order) => order.id);

    let items: OrderItemRow[] = [];
    if (orderIds.length) {
      const { data: itemRows, error: itemsError } = await db
        .from("order_items")
        .select(
          "order_id,seller_id,listing_id,unit_price_cents,qty,shipping_cents,tip_cents,creator_tip_cents,platform_fee_cents,platform_tip_cents,payout_cents",
        )
        .in("order_id", orderIds);
      if (itemsError) throw new Error("Bestellpositionen konnten nicht geladen werden.");
      items = (itemRows ?? []) as OrderItemRow[];
    }

    const sellerIds = [...new Set(items.map((item) => item.seller_id))];
    const sellerPro = new Map<string, boolean>();
    if (sellerIds.length) {
      const { data: profiles } = await db
        .from("profiles")
        .select("id,is_pro,pro_expires_at")
        .in("id", sellerIds);
      for (const profile of profiles ?? []) {
        sellerPro.set(profile.id, isProActive(!!profile.is_pro, profile.pro_expires_at));
      }
    }

    let platformTaxMode: PlatformTaxMode = "kleinunternehmer";
    let foundingYear: number | null = null;
    const settingsResult = await db
      .from("platform_settings")
      .select("platform_tax_mode,founding_year")
      .eq("id", 1)
      .maybeSingle();
    if (settingsResult.error) {
      // Fallback, falls die Migration für founding_year noch nicht angewendet ist.
      const fallback = await db
        .from("platform_settings")
        .select("platform_tax_mode")
        .eq("id", 1)
        .maybeSingle();
      platformTaxMode = normalizePlatformTaxMode(
        (fallback.data as { platform_tax_mode?: unknown } | null)?.platform_tax_mode,
      );
    } else {
      const row = settingsResult.data as { platform_tax_mode?: unknown; founding_year?: unknown } | null;
      platformTaxMode = normalizePlatformTaxMode(row?.platform_tax_mode);
      foundingYear = normalizeFoundingYear(row?.founding_year);
    }

    let operatorApps: OperatorApp[] = [];
    const appsResult = await db
      .from("platform_settings")
      .select("operator_apps")
      .eq("id", 1)
      .maybeSingle();
    if (!appsResult.error) {
      operatorApps = sanitizeOperatorApps((appsResult.data as { operator_apps?: unknown } | null)?.operator_apps);
    }

    // Pro-Abos werden derzeit nicht direkt verkauft (kein Pro-Checkout).
    // Geschenke, Aktionscodes, Admin-Freischaltungen und Empfehlungs-Boni sind
    // keine bezahlten Pro-Zahlungen und zählen deshalb nicht mit. Sobald es
    // einen Pro-Checkout gibt, werden hier nur die tatsächlich bezahlten
    // Pro-Zahlungen aus dieser Quelle summiert.
    const activeProCount = 0;
    const proSubscriptionCents = 0;

    const itemsByOrder = new Map<string, OrderItemRow[]>();
    for (const item of items) {
      const list = itemsByOrder.get(item.order_id) ?? [];
      list.push(item);
      itemsByOrder.set(item.order_id, list);
    }

    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();
    let commissionCents = 0;
    let tipFeeCents = 0;
    let protectionCents = 0;
    let gmvCents = 0;
    let openEscrowCents = 0;
    let monthRevenueCents = 0;
    let monthPaymentVolumeCents = 0;
    let monthPayments = 0;
    let yearRevenueCents = 0;
    let yearPaymentVolumeCents = 0;
    let yearPayments = 0;
    const csvOrders: OperatorOrderRow[] = [];

    for (const order of orders) {
      const orderItems = itemsByOrder.get(order.id) ?? [];
      const productsCents = orderItems.reduce(
        (sum, item) => sum + item.unit_price_cents * item.qty + item.shipping_cents,
        0,
      );
      const tipsCents = orderItems.reduce((sum, item) => sum + (item.tip_cents ?? 0), 0);
      const orderProtection = buyerProtectionFeeCents(productsCents);
      const orderCommission = orderItems.reduce((sum, item) => {
        const fallback = feeCents(
          item.unit_price_cents,
          sellerPro.get(item.seller_id) ?? false,
          "digital",
        ) * item.qty;
        return sum + (item.platform_fee_cents ?? fallback);
      }, 0);
      const orderTipFees = orderItems.reduce((sum, item) => sum + (item.platform_tip_cents ?? 0), 0);

      commissionCents += orderCommission;
      tipFeeCents += orderTipFees;
      protectionCents += orderProtection;
      gmvCents += productsCents + tipsCents;

      const paidDate = new Date(order.paid_at ?? order.created_at);
      const createdYear = paidDate.getFullYear();
      if (createdYear === currentYear) {
        const revenue = orderCommission + orderTipFees + orderProtection;
        yearRevenueCents += revenue;
        yearPaymentVolumeCents += order.total_cents;
        yearPayments += 1;
        if (paidDate.getMonth() === currentMonth) {
          monthRevenueCents += revenue;
          monthPaymentVolumeCents += order.total_cents;
          monthPayments += 1;
        }
      }

      const escrow = escrowState(order.created_at, false).state;
      if (escrow === "held") {
        openEscrowCents += orderItems.reduce((sum, item) => {
          const fallbackPayout =
            (item.unit_price_cents - feeCents(item.unit_price_cents, sellerPro.get(item.seller_id) ?? false, "digital")) * item.qty;
          return sum + (item.payout_cents ?? fallbackPayout) + item.shipping_cents + (item.creator_tip_cents ?? 0);
        }, 0);
      }

      csvOrders.push({
        orderId: order.id,
        paidAt: order.paid_at ?? order.created_at,
        grossCents: productsCents + tipsCents + orderProtection,
        feeCents: orderCommission + orderTipFees,
        protectionCents: orderProtection,
        buyerCountry: order.buyer_country ?? null,
      });
    }

    return {
      commissionCents,
      tipFeeCents,
      protectionCents,
      gmvCents,
      openEscrowCents,
      activeProCount,
      proSubscriptionCents,
      monthRevenueCents,
      monthPaymentVolumeCents,
      monthPayments,
      yearRevenueCents,
      yearPaymentVolumeCents,
      yearPayments,
      foundingYear,
      platformTaxMode,
      operatorApps,
      orders: csvOrders,
    };
  });

/** Betreiber: Gründungsjahr für die § 19 UStG-Grenze speichern (leer = kein Gründungsjahr). */
export const savePlatformFoundingYear = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { foundingYear: unknown }) => ({ foundingYear: d?.foundingYear ?? null }))
  .handler(async ({ data, context }): Promise<{ foundingYear: number | null }> => {
    await assertAdmin(context as AdminCtx);
    let foundingYear: number | null = null;
    if (data.foundingYear !== null && data.foundingYear !== "") {
      const year = Number(data.foundingYear);
      if (!Number.isInteger(year) || year < 2000 || year > 2100) {
        throw new Error("Bitte ein gültiges Gründungsjahr zwischen 2000 und 2100 angeben.");
      }
      foundingYear = year;
    }
    const db = await adminDb();
    const { error } = await db
      .from("platform_settings")
      .upsert({ id: 1, founding_year: foundingYear, updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) {
      throw new Error("Gründungsjahr konnte nicht gespeichert werden. Ist die neueste Datenbank-Migration angewendet?");
    }
    return { foundingYear };
  });

/** Betreiber: eigene Dienste und Fixkosten speichern. */
export const saveOperatorApps = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { apps: unknown }) => ({ apps: sanitizeOperatorApps(d?.apps) }))
  .handler(async ({ data, context }): Promise<{ apps: OperatorApp[] }> => {
    await assertAdmin(context as AdminCtx);
    const db = await adminDb();
    const { error } = await db
      .from("platform_settings")
      .upsert({ id: 1, operator_apps: data.apps as never, updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) {
      throw new Error("Apps & Kosten konnten nicht gespeichert werden. Ist die neueste Datenbank-Migration angewendet?");
    }
    return { apps: data.apps };
  });

export type Dac7SellerRow = {
  sellerId: string;
  handle: string | null;
  email: string | null;
  salesCount: number;
  grossCents: number;
  payoutCents: number;
  taxStatus: string | null;
  missingTaxData: boolean;
};

/** DAC7: nur Verkäufer über 30 Verkäufe oder über 2.000 € im laufenden Kalenderjahr. */
export const fetchDac7Report = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Dac7SellerRow[]> => {
    await assertAdmin(context as AdminCtx);
    const db = await adminDb();
    const yearStart = new Date(new Date().getFullYear(), 0, 1).toISOString();

    const { data: itemRows, error: itemsError } = await db
      .from("order_items")
      .select("order_id,seller_id,qty,unit_price_cents,shipping_cents,creator_tip_cents,payout_cents,orders!inner(status,created_at)")
      .gte("orders.created_at", yearStart)
      .in("orders.status", ["paid", "fulfilled"])
      .limit(10000);
    if (itemsError) throw new Error("DAC7-Verkäufe konnten nicht geladen werden.");

    const stats = new Map<string, { count: number; grossCents: number; payoutCents: number }>();
    for (const row of (itemRows ?? []) as unknown as {
      seller_id: string;
      qty: number;
      unit_price_cents: number;
      shipping_cents: number;
      creator_tip_cents: number;
      payout_cents: number | null;
    }[]) {
      const entry = stats.get(row.seller_id) ?? { count: 0, grossCents: 0, payoutCents: 0 };
      entry.count += 1;
      entry.grossCents += row.unit_price_cents * row.qty + row.shipping_cents + (row.creator_tip_cents ?? 0);
      entry.payoutCents += row.payout_cents ?? row.unit_price_cents * row.qty;
      stats.set(row.seller_id, entry);
    }

    const reportable = [...stats.entries()]
      .filter(([, value]) => isDac7Reportable(value.count, value.grossCents))
      .sort((a, b) => b[1].grossCents - a[1].grossCents);
    if (reportable.length === 0) return [];

    const ids = reportable.map(([id]) => id);
    const { data: profileRows } = await db
      .from("profiles")
      .select("id,handle,tax_status")
      .in("id", ids);
    const profileById = new Map(
      ((profileRows ?? []) as unknown as { id: string; handle: string | null; tax_status?: string | null }[]).map(
        (profile) => [profile.id, profile],
      ),
    );

    const rows: Dac7SellerRow[] = [];
    for (const [sellerId, value] of reportable) {
      const profile = profileById.get(sellerId);
      let email: string | null = null;
      try {
        const { data: userData } = await db.auth.admin.getUserById(sellerId);
        email = userData.user?.email ?? null;
      } catch {
        email = null;
      }
      const taxStatus = normalizeSellerTaxStatus(profile?.tax_status);
      rows.push({
        sellerId,
        handle: profile?.handle ?? null,
        email,
        salesCount: value.count,
        grossCents: value.grossCents,
        payoutCents: value.payoutCents,
        taxStatus,
        missingTaxData: taxStatus === null,
      });
    }
    return rows;
  });


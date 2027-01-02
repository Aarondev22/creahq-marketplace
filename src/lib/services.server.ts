import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type CheckoutServiceLine = {
  orderItemId: string;
  listingId: string;
  sellerId: string;
  title: string;
  packageId: string;
  packageName: string;
  priceCents: number;
  deliveryDays: number;
  revisions: number;
};

export async function createServiceOrdersForCheckout(
  db: SupabaseClient<Database>,
  input: { orderId: string; buyerId: string; lines: CheckoutServiceLine[] },
) {
  if (!input.lines.length) return;
  const listingIds = [...new Set(input.lines.map((line) => line.listingId))];
  const { data: requirements, error: requirementsError } = await db
    .from("listing_requirements")
    .select("id,listing_id,question,required,position")
    .in("listing_id", listingIds)
    .order("position", { ascending: true });
  if (requirementsError) throw new Error("Die Briefing-Fragen konnten nicht gespeichert werden.");

  const rows = input.lines.map((line) => ({
    order_item_id: line.orderItemId,
    order_id: input.orderId,
    listing_id: line.listingId,
    package_id: line.packageId,
    buyer_id: input.buyerId,
    seller_id: line.sellerId,
    listing_title: line.title,
    package_name: line.packageName,
    price_cents: line.priceCents,
    delivery_days: line.deliveryDays,
    revisions_total: line.revisions,
    requirements_snapshot: (requirements ?? [])
      .filter((requirement) => requirement.listing_id === line.listingId)
      .map((requirement) => ({ id: requirement.id, question: requirement.question, required: requirement.required })),
  }));

  // Webhooks may run more than once. Existing service orders stay untouched.
  const { data: existing, error: existingError } = await db
    .from("service_orders")
    .select("order_item_id")
    .in("order_item_id", rows.map((row) => row.order_item_id));
  if (existingError) throw new Error("Der Service-Auftrag konnte nicht vorbereitet werden.");
  const existingIds = new Set((existing ?? []).map((row) => row.order_item_id));
  const freshRows = rows.filter((row) => !existingIds.has(row.order_item_id));
  if (!freshRows.length) return;

  const { data: inserted, error } = await db.from("service_orders").insert(freshRows).select("id");
  if (error) throw new Error("Der Service-Auftrag konnte nicht vorbereitet werden.");
  const events = (inserted ?? []).map((row) => ({
    service_order_id: row.id,
    actor_id: input.buyerId,
    event_type: "created" as const,
    body: "Auftrag nach dem Kauf angelegt. Die Lieferfrist startet nach dem Briefing.",
  }));
  if (events.length) {
    const { error: eventError } = await db.from("service_order_events").insert(events);
    if (eventError) throw new Error("Das Auftragsprotokoll konnte nicht angelegt werden.");
  }
}

/** Creates service orders after a paid order is finalized. Safe to call repeatedly. */
export async function finalizeServiceOrdersForPaidOrder(
  db: SupabaseClient<Database>,
  orderId: string,
) {
  const { data: order, error: orderError } = await db
    .from("orders")
    .select("id,buyer_id,status")
    .eq("id", orderId)
    .maybeSingle();
  if (orderError) throw new Error("Der Auftrag konnte nicht geladen werden.");
  if (!order || (order.status !== "paid" && order.status !== "fulfilled")) return;

  const { data: items, error: itemsError } = await db
    .from("order_items")
    .select("id,listing_id,seller_id,unit_price_cents,title_snapshot,service_package_id")
    .eq("order_id", orderId)
    .not("service_package_id", "is", null);
  if (itemsError) throw new Error("Die Service-Positionen konnten nicht geladen werden.");
  const serviceItems = (items ?? []).filter((item) => Boolean(item.service_package_id));
  if (!serviceItems.length) return;

  const packageIds = [...new Set(serviceItems.map((item) => item.service_package_id!))];
  const { data: packages, error: packagesError } = await db
    .from("listing_packages")
    .select("id,listing_id,name,price_cents,delivery_days,revisions")
    .in("id", packageIds);
  if (packagesError) throw new Error("Die gebuchten Pakete konnten nicht geladen werden.");

  const lines: CheckoutServiceLine[] = [];
  for (const item of serviceItems) {
    const pkg = (packages ?? []).find(
      (candidate) => candidate.id === item.service_package_id && candidate.listing_id === item.listing_id,
    );
    if (!pkg) continue;
    lines.push({
      orderItemId: item.id,
      listingId: item.listing_id,
      sellerId: item.seller_id,
      title: item.title_snapshot ?? "Service",
      packageId: pkg.id,
      packageName: pkg.name,
      priceCents: item.unit_price_cents,
      deliveryDays: pkg.delivery_days,
      revisions: pkg.revisions,
    });
  }
  await createServiceOrdersForCheckout(db, { orderId, buyerId: order.buyer_id, lines });
}

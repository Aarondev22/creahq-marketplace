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
  const { data: inserted, error } = await db.from("service_orders").insert(rows).select("id");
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

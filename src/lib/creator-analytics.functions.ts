import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type CreatorAnalyticsEvent = {
  event_date: string;
  listing_id: string | null;
  event_type: "shop_view" | "listing_view" | "cart_add";
  event_count: number;
};

function parseEventType(value: string): CreatorAnalyticsEvent["event_type"] {
  if (value === "shop_view" || value === "listing_view" || value === "cart_add") return value;
  throw new Error("Die Shop-Statistiken enthalten einen unbekannten Ereignistyp.");
}

export const fetchCreatorAnalytics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CreatorAnalyticsEvent[]> => {
    const { data, error } = await context.supabase.rpc("get_creator_analytics");
    if (error) throw new Error("Deine Shop-Statistiken konnten nicht geladen werden.");
    return (data ?? []).map((event) => ({ ...event, event_type: parseEventType(event.event_type) }));
  });

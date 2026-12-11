import { supabase } from "@/integrations/supabase/client";

type CreatorAnalyticsType = "shop_view" | "listing_view" | "cart_add";

function visitorId(): string | null {
  try {
    const key = "creahq:analytics-visitor";
    const saved = localStorage.getItem(key);
    if (saved && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saved)) {
      return saved;
    }
    const id = crypto.randomUUID();
    localStorage.setItem(key, id);
    return id;
  } catch {
    return null;
  }
}

export async function recordCreatorAnalytics(
  eventType: CreatorAnalyticsType,
  entityId: string,
): Promise<void> {
  const id = visitorId();
  if (!id) return;
  const { error } = await supabase.rpc("record_creator_analytics", {
    p_event_type: eventType,
    p_entity_id: entityId,
    p_visitor_id: id,
  });
  if (error) throw new Error(error.message);
}

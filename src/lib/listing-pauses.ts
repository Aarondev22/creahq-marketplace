/** Setzt abgelaufene, zeitlich begrenzte Admin-Pausen von Produkten zurück. */
export async function resumeExpiredAdminListingPauses(): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from("listings")
      .update({
        status: "published",
        pause_reason: null,
        moderation_note: null,
        paused_until: null,
        moderation_at: now,
      } as never)
      .eq("status", "draft")
      .eq("pause_reason", "admin_paused")
      .not("paused_until", "is", null)
      .lte("paused_until", now);
    if (error) {
      console.warn("[admin-pause] expired pauses could not be resumed", error);
    }
  } catch (error) {
    console.warn("[admin-pause] expired pauses could not be resumed", error);
  }
}

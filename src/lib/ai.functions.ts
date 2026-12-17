import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin, type AdminCtx } from "@/lib/admin.functions";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reporter (oder Admin) kann die KI-Prüfung einer eigenen Meldung anstoßen. */
export const runReportAiTriage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { reportId: string }) => {
    const reportId = String(input?.reportId ?? "");
    if (!UUID_RE.test(reportId)) throw new Error("Ungültige Meldung.");
    return { reportId };
  })
  .handler(async ({ data, context }) => {
    let isAdmin = false;
    try {
      await assertAdmin(context as AdminCtx);
      isAdmin = true;
    } catch {
      isAdmin = false;
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: report, error } = await supabaseAdmin
      .from("reports")
      .select("reporter_id")
      .eq("id", data.reportId)
      .maybeSingle();
    if (error || !report) throw new Error("Meldung nicht gefunden.");
    if (!isAdmin && report.reporter_id !== context.userId) throw new Error("Keine Berechtigung.");
    const { triageReport } = await import("@/lib/ai-autopilot.server");
    return triageReport(data.reportId);
  });

/** Absender eines Kontaktformulars kann die KI-Antwort im Support-Chat anstoßen. */
export const runContactAiReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { contactMessageId: string }) => {
    const contactMessageId = String(input?.contactMessageId ?? "");
    if (!UUID_RE.test(contactMessageId)) throw new Error("Ungültige Nachricht.");
    return { contactMessageId };
  })
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: contact, error } = await supabaseAdmin
      .from("contact_messages")
      .select("sender_id,conversation_id")
      .eq("id", data.contactMessageId)
      .maybeSingle();
    if (error || !contact || contact.sender_id !== context.userId || !contact.conversation_id) {
      throw new Error("Keine Berechtigung.");
    }
    const { replyToContactMessage } = await import("@/lib/ai-autopilot.server");
    return replyToContactMessage(data.contactMessageId);
  });

/** Admin kann die KI-Prüfung eines eskalierten Bestellfalls manuell anstoßen. */
export const runDisputeAiTriage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { disputeId: string }) => {
    const disputeId = String(input?.disputeId ?? "");
    if (!UUID_RE.test(disputeId)) throw new Error("Ungültiger Bestellfall.");
    return { disputeId };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context as AdminCtx);
    const { triageDispute } = await import("@/lib/ai-autopilot.server");
    return triageDispute(data.disputeId);
  });

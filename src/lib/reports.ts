import { supabase } from "@/integrations/supabase/client";
import { runReportAiTriage } from "@/lib/ai.functions";

export type ReportTarget = "listing" | "shop" | "chat" | "order";

export const ORDER_PROBLEM_REASONS = [
  { value: "not_received", label: "Artikel nicht erhalten" },
  { value: "damaged", label: "Beschädigt angekommen" },
  { value: "not_as_described", label: "Entspricht nicht der Beschreibung" },
  { value: "other", label: "Sonstiges" },
] as const;

export const REPORT_REASONS = [
  { value: "copyright", label: "Urheberrechtsverletzung / Plagiat" },
  { value: "sexual_content", label: "Sexuelle / jugendgefährdende Inhalte" },
  { value: "illegal_goods", label: "Verbotene Waren" },
  { value: "hate_or_abuse", label: "Hassrede oder Belästigung" },
  { value: "fraud_or_spam", label: "Betrug / Spam" },
  { value: "other", label: "Sonstiges" },
] as const;

export function reportReasonLabel(reason: string) {
  return REPORT_REASONS.find((item) => item.value === reason)?.label ?? reason;
}

export async function createReport(input: {
  targetType: ReportTarget;
  targetId: string;
  reason: string;
  note?: string;
  evidenceUrl?: string;
  lossName?: string;
}) {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) throw new Error("Bitte melde dich an, um zu melden.");
  const { data: created, error } = await supabase
    .from("reports")
    .insert({
      reporter_id: uid,
      target_type: input.targetType,
      target_id: input.targetId,
      reason: input.reason,
      note: input.note?.slice(0, 600) || null,
      evidence_url: input.evidenceUrl?.slice(0, 500) || null,
      loss_declared_name: input.lossName?.trim().slice(0, 120) || null,
      loss_declared_at: input.lossName ? new Date().toISOString() : null,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  try {
    await runReportAiTriage({ data: { reportId: created.id } });
  } catch (aiError) {
    console.warn("AI triage for report could not run.", aiError);
  }
  return { ok: true };
}

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import {
  contactRateLimitSubject,
  validateContactInput,
  type ContactInput,
} from "@/lib/contact-rules";

function isMissingContactColumn(error: { code?: string; message?: string }) {
  const message = (error.message ?? "").toLowerCase();
  return (error.code === "42703" || error.code === "PGRST204") && /sender_id|conversation_id/.test(message);
}

function requestIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

export const submitContactMessage = createServerFn({ method: "POST" })
  .inputValidator((d: ContactInput & { conversationId?: unknown }) => ({
    name: d?.name,
    email: d?.email,
    message: d?.message,
    website: d?.website,
    startedAt: d?.startedAt,
    conversationId: d?.conversationId ? String(d.conversationId).slice(0, 80) : "",
  }))
  .handler(async ({ data }) => {
    const validation = validateContactInput(data);
    if (!validation.ok) throw new Error(validation.error);

    const request = getRequest();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ip = requestIp(request);
    const rateSubject = contactRateLimitSubject(`contact:${validation.value.email}:${ip}`);
    const { data: allowed, error: rateError } = await supabaseAdmin.rpc("check_launch_cooldown", {
      _scope: "contact-message",
      _subject_id: rateSubject,
      _window_seconds: 3600,
      _max_attempts: 5,
    });
    if (rateError) {
      console.error("[contact] rate limit check failed", rateError);
      throw new Error("Deine Nachricht konnte gerade nicht geprüft werden. Bitte versuche es erneut.");
    }
    if (allowed === false) {
      throw new Error("Zu viele Nachrichten in kurzer Zeit. Bitte versuche es später erneut.");
    }

    let senderId: string | null = null;
    const authHeader = request.headers.get("authorization") ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      if (token) {
        const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(token);
        if (!userError && userData.user) senderId = userData.user.id;
      }
    }

    let conversationId: string | null = null;
    if (senderId && data.conversationId) {
      const { data: conversation } = await supabaseAdmin
        .from("conversations")
        .select("id")
        .eq("id", data.conversationId)
        .eq("buyer_id", senderId)
        .maybeSingle();
      conversationId = conversation?.id ?? null;
    }

    const payload = {
      name: validation.value.name,
      email: validation.value.email,
      message: validation.value.message,
    };
    const extra = { sender_id: senderId, conversation_id: conversationId };
    let insertError = (await supabaseAdmin.from("contact_messages").insert({ ...payload, ...extra })).error;
    if (insertError && isMissingContactColumn(insertError)) {
      insertError = (await supabaseAdmin.from("contact_messages").insert(payload)).error;
    }
    if (insertError) {
      console.error("[contact] unable to save message", insertError);
      throw new Error("Deine Nachricht konnte nicht gespeichert werden. Bitte versuche es per E-Mail.");
    }

    return { ok: true, conversationId };
  });

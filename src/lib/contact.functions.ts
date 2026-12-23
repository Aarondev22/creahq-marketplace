import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  contactRateLimitSubject,
  normalizeContactStatus,
  validateContactInput,
  type ContactStatus,
  type ContactInput,
} from "@/lib/contact-rules";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMissingContactColumn(error: { code?: string; message?: string }) {
  const message = (error.message ?? "").toLowerCase();
  return (error.code === "42703" || error.code === "PGRST204") && /sender_id|conversation_id|topic|priority/.test(message);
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
    topic: d?.topic,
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
    // Schutz gegen Spam. Fehlt die RPC-Funktion oder schlägt sie fehl, wird die Nachricht trotzdem gespeichert.
    let allowed: boolean | null = null;
    try {
      const { data: rpcAllowed, error: rateError } = await supabaseAdmin.rpc("check_launch_cooldown", {
        _scope: "contact-message",
        _subject_id: rateSubject,
        _window_seconds: 3600,
        _max_attempts: 5,
      });
      if (rateError) {
        console.warn("[contact] rate limit check failed; saving message anyway", rateError);
      } else {
        allowed = rpcAllowed !== false;
      }
    } catch (rateException) {
      console.warn("[contact] rate limit check unavailable; saving message anyway", rateException);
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
    const topicPayload = {
      topic: validation.value.topic,
      priority: validation.value.priority,
    };
    const extra = { sender_id: senderId, conversation_id: conversationId };
    const first = await supabaseAdmin
      .from("contact_messages")
      .insert({ ...payload, ...topicPayload, ...extra })
      .select("id")
      .single();
    let inserted = first.data as { id: string } | null;
    let insertError = first.error;
    if (insertError && isMissingContactColumn(insertError)) {
      const second = await supabaseAdmin
        .from("contact_messages")
        .insert({ ...payload, ...extra })
        .select("id")
        .single();
      inserted = second.data as { id: string } | null;
      insertError = second.error;
    }
    if (insertError && isMissingContactColumn(insertError)) {
      const third = await supabaseAdmin.from("contact_messages").insert(payload).select("id").single();
      inserted = third.data as { id: string } | null;
      insertError = third.error;
    }
    if (insertError || !inserted) {
      console.error("[contact] unable to save message", insertError);
      throw new Error("Deine Nachricht konnte nicht gespeichert werden. Bitte versuche es per E-Mail.");
    }

    if (validation.value.priority === "high") {
      // Wichtige Tarif-Anfrage: Admins bekommen eine Extra-Benachrichtigung.
      try {
        const { data: roleRows } = await supabaseAdmin
          .from("user_roles")
          .select("user_id")
          .in("role", ["founder", "admin"]);
        const adminIds = [...new Set((roleRows ?? []).map((role) => role.user_id))].filter(
          (userId) => userId !== senderId,
        );
        if (adminIds.length) {
          await supabaseAdmin.from("notifications").insert(
            adminIds.map((userId) => ({
              user_id: userId,
              category: "message",
              title: "Wichtige Anfrage über Tarife",
              body: `${validation.value.name}: ${validation.value.message.slice(0, 120)}`,
              link: conversationId
                ? `/nachrichten?c=${encodeURIComponent(conversationId)}`
                : "/#admin-kontakt",
            })),
          );
        }
      } catch (notifyError) {
        console.warn("[contact] important request notification failed", notifyError);
      }
    }

    return { ok: true, conversationId, messageId: inserted.id };
  });

/** Für Kunden: prüfen, ob der aktuelle Chat zu einem Kontakt-Anliegen gehört. */
export const getSupportResolution = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { conversationId: string }) => {
    const conversationId = String(d?.conversationId ?? "");
    if (!UUID_RE.test(conversationId)) throw new Error("Ungültiger Chat.");
    return { conversationId };
  })
  .handler(async ({ data, context }): Promise<{ contactMessageId: string; status: ContactStatus } | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("contact_messages")
      .select("id,handled,status")
      .eq("conversation_id", data.conversationId)
      .eq("sender_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      console.warn("[contact] resolution lookup failed", error.message);
      return null;
    }
    if (!row) return null;
    return { contactMessageId: row.id, status: normalizeContactStatus(row.status, row.handled) };
  });

/** Für Kunden: „Problem gelöst“ oder „Noch nicht gelöst“ setzen. */
export const setSupportResolution = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { conversationId: string; solved: boolean }) => {
    const conversationId = String(d?.conversationId ?? "");
    if (!UUID_RE.test(conversationId)) throw new Error("Ungültiger Chat.");
    return { conversationId, solved: d?.solved === true };
  })
  .handler(async ({ data, context }): Promise<{ status: ContactStatus }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("contact_messages")
      .select("id")
      .eq("conversation_id", data.conversationId)
      .eq("sender_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !row) throw new Error("Kein Support-Anliegen gefunden.");

    const nextStatus: ContactStatus = data.solved ? "closed" : "new";
    const { error: updateError } = await supabaseAdmin
      .from("contact_messages")
      .update({ handled: data.solved, status: nextStatus })
      .eq("id", row.id);
    if (updateError) throw new Error("Deine Antwort konnte nicht gespeichert werden.");

    if (!data.solved) {
      try {
        const { data: roleRows } = await supabaseAdmin
          .from("user_roles")
          .select("user_id")
          .in("role", ["founder", "admin"]);
        const adminIds = [...new Set((roleRows ?? []).map((role) => role.user_id))].filter(
          (userId) => userId !== context.userId,
        );
        if (adminIds.length) {
          await supabaseAdmin.from("notifications").insert(
            adminIds.map((userId) => ({
              user_id: userId,
              category: "message",
              title: "Problem noch nicht gelöst",
              body: "Ein Kontakt-Anliegen wurde als noch nicht gelöst gemeldet.",
              link: `/nachrichten?c=${encodeURIComponent(data.conversationId)}`,
            })),
          );
        }
      } catch (notifyError) {
        console.warn("[contact] admin notification failed", notifyError);
      }
    }

    return { status: nextStatus };
  });

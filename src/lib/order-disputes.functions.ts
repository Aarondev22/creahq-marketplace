import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_PROBLEM_LABELS: Record<string, string> = {
  not_received: "Artikel nicht erhalten",
  damaged: "Beschädigt angekommen",
  not_as_described: "Entspricht nicht der Beschreibung",
  other: "Sonstiges",
};

export const openOrderDisputes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { orderId: string; reason: string; note?: string; lossName?: string }) => {
    const orderId = String(input?.orderId ?? "");
    const reason = String(input?.reason ?? "");
    const note = String(input?.note ?? "").trim().slice(0, 2500);
    const lossName = String(input?.lossName ?? "").trim().slice(0, 120);
    if (!UUID_RE.test(orderId)) throw new Error("Ungültige Bestellnummer.");
    if (!Object.hasOwn(ORDER_PROBLEM_LABELS, reason)) throw new Error("Ungültiger Problemgrund.");
    if (reason === "not_received" && lossName.length < 3) {
      throw new Error("Bitte bestätige die Verlusterklärung mit deinem vollen Namen.");
    }
    return { orderId, reason, note, lossName };
  })
  .handler(async ({ data, context }) => {
    const { data: active, error: activeError } = await context.supabase.rpc("is_account_active");
    if (activeError || !active) throw new Error("Dein Konto ist derzeit pausiert oder gesperrt.");

    const { data: order, error: orderError } = await context.supabase
      .from("orders")
      .select("id,buyer_id")
      .eq("id", data.orderId)
      .maybeSingle();
    if (orderError || !order || order.buyer_id !== context.userId) {
      throw new Error("Diese Bestellung konnte nicht geprüft werden.");
    }

    const { data: items, error: itemsError } = await context.supabase
      .from("order_items")
      .select("seller_id")
      .eq("order_id", data.orderId);
    if (itemsError) throw new Error("Die Verkäufer dieser Bestellung konnten nicht geladen werden.");
    const sellerIds = [...new Set((items ?? []).map((item) => item.seller_id))]
      .filter((sellerId) => sellerId !== context.userId);
    if (sellerIds.length === 0) throw new Error("Für diese Bestellung wurde kein erreichbarer Verkäufer gefunden.");

    const opened: { disputeId: string; conversationId: string; created: boolean }[] = [];
    const label = ORDER_PROBLEM_LABELS[data.reason]!;
    const body = [
      `Bestellproblem #${data.orderId.slice(0, 8)}: ${label}`,
      data.note ? `\n\n${data.note}` : "",
      data.reason === "not_received" ? `\n\nVerlusterklärung bestätigt durch: ${data.lossName}` : "",
    ].join("");

    for (const sellerId of sellerIds) {
      const { data: existingDispute, error: disputeLookupError } = await context.supabase
        .from("disputes")
        .select("id,conversation_id")
        .eq("order_id", data.orderId)
        .eq("seller_id", sellerId)
        .eq("opened_by", context.userId)
        .in("status", ["open", "investigating"])
        .maybeSingle();
      if (disputeLookupError) throw new Error("Ein offener Bestellfall konnte nicht geprüft werden.");
      if (existingDispute?.id && existingDispute.conversation_id) {
        opened.push({ disputeId: existingDispute.id, conversationId: existingDispute.conversation_id, created: false });
        continue;
      }

      const { data: existingConversation, error: conversationLookupError } = await context.supabase
        .from("conversations")
        .select("id")
        .is("listing_id", null)
        .eq("buyer_id", context.userId)
        .eq("seller_id", sellerId)
        .is("buyer_deleted_at", null)
        .is("seller_deleted_at", null)
        .maybeSingle();
      if (conversationLookupError) throw new Error("Der Verkäufer-Chat konnte nicht geladen werden.");

      let conversationId = existingConversation?.id;
      if (!conversationId) {
        const { data: createdConversation, error: createConversationError } = await context.supabase
          .from("conversations")
          .insert({ listing_id: null, buyer_id: context.userId, seller_id: sellerId })
          .select("id")
          .single();
        if (createConversationError && createConversationError.code !== "23505") {
          throw new Error("Der Verkäufer-Chat konnte nicht erstellt werden.");
        }
        conversationId = createdConversation?.id;
        if (!conversationId) {
          const { data: racedConversation, error: raceError } = await context.supabase
            .from("conversations")
            .select("id")
            .is("listing_id", null)
            .eq("buyer_id", context.userId)
            .eq("seller_id", sellerId)
            .is("buyer_deleted_at", null)
            .is("seller_deleted_at", null)
            .maybeSingle();
          if (raceError || !racedConversation) throw new Error("Der Verkäufer-Chat konnte nicht geladen werden.");
          conversationId = racedConversation.id;
        }
      }

      const { data: dispute, error: createDisputeError } = await context.supabase
        .from("disputes")
        .insert({
          order_id: data.orderId,
          opened_by: context.userId,
          seller_id: sellerId,
          conversation_id: conversationId,
          reason: body.slice(0, 4000),
        })
        .select("id")
        .single();
      if (createDisputeError) {
        if (createDisputeError.code === "23505") {
          const { data: racedDispute, error: raceError } = await context.supabase
            .from("disputes")
            .select("id,conversation_id")
            .eq("order_id", data.orderId)
            .eq("seller_id", sellerId)
            .eq("opened_by", context.userId)
            .in("status", ["open", "investigating"])
            .maybeSingle();
          if (raceError || !racedDispute?.id || !racedDispute.conversation_id) {
            throw new Error("Der Bestellfall konnte nicht geladen werden.");
          }
          opened.push({ disputeId: racedDispute.id, conversationId: racedDispute.conversation_id, created: false });
          continue;
        }
        throw new Error("Der Bestellfall konnte nicht gespeichert werden.");
      }

      const { error: messageError } = await context.supabase.from("messages").insert({
        conversation_id: conversationId,
        sender_id: context.userId,
        body,
      });
      if (messageError) throw new Error("Der Bestellfall wurde gespeichert, aber die Nachricht an den Verkäufer konnte nicht gesendet werden.");

      await context.supabase
        .from("conversations")
        .update({ last_message_at: new Date().toISOString() })
        .eq("id", conversationId);
      const { error: notificationError } = await context.supabase.from("notifications").insert({
        user_id: sellerId,
        category: "message",
        title: "Nachricht zu einer Bestellung",
        body: "Ein Käufer hat ein Problem zu einer Bestellung gemeldet.",
        link: `/nachrichten?c=${encodeURIComponent(conversationId)}`,
      });
      if (notificationError) console.warn("Order issue message notification could not be created.", notificationError);
      opened.push({ disputeId: dispute.id, conversationId, created: true });
    }

    return { disputes: opened };
  });

export const decideOrderDispute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { disputeId: string; resolved: boolean }) => {
    const disputeId = String(input?.disputeId ?? "");
    if (!UUID_RE.test(disputeId)) throw new Error("Ungültiger Bestellfall.");
    if (typeof input?.resolved !== "boolean") throw new Error("Ungültige Entscheidung.");
    return { disputeId, resolved: input.resolved };
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("buyer_decide_dispute", {
      p_dispute_id: data.disputeId,
      p_resolved: data.resolved,
    });
    if (error) throw new Error("Der Bestellfall konnte nicht aktualisiert werden.");
    if (!data.resolved) {
      // Eskalierter Fall: KI-Autopilot übernimmt, wenn Modus + API-Key gesetzt sind.
      // Bei erneuter Meldung entscheidet die KI bewusst nicht (siehe triageDispute).
      try {
        const { triageDispute } = await import("@/lib/ai-autopilot.server");
        const ai = await triageDispute(data.disputeId);
        return { ok: true, ai };
      } catch (aiError) {
        console.warn("AI triage for dispute could not run.", aiError);
      }
    }
    return { ok: true, ai: null };
  });

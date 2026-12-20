import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type AdminDb = SupabaseClient<Database>;

const REPORT_ACTIONS = ["dismiss", "block_listing", "escalate"] as const;
const DISPUTE_DECISIONS = ["buyer", "seller", "needs_human"] as const;

async function adminDb(): Promise<AdminDb> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as AdminDb;
}

async function loadAiConfig(db: AdminDb): Promise<{ enabled: boolean; apiKey: string }> {
  const { data, error } = await db
    .from("platform_settings")
    .select("moderation_mode,ai_api_key")
    .eq("id", 1)
    .maybeSingle();
  if (error) {
    console.warn("[ai-autopilot] settings unavailable", error.message);
    return { enabled: false, apiKey: "" };
  }
  const row = (data ?? {}) as { moderation_mode?: string | null; ai_api_key?: string | null };
  return {
    enabled: row.moderation_mode === "ai_autopilot" && !!row.ai_api_key,
    apiKey: row.ai_api_key ?? "",
  };
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function callAiJson(
  apiKey: string,
  system: string,
  user: string,
): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    if (apiKey.startsWith("sk-ant-")) {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "claude-3-5-haiku-latest",
          max_tokens: 800,
          system,
          messages: [{ role: "user", content: user }],
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        console.warn("[ai-autopilot] anthropic request failed", response.status);
        return null;
      }
      const json = (await response.json()) as { content?: { type?: string; text?: string }[] };
      const text = (json.content ?? [])
        .map((part) => (part.type === "text" ? part.text ?? "" : ""))
        .join("");
      return parseJsonObject(text);
    }

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      console.warn("[ai-autopilot] openai request failed", response.status);
      return null;
    }
    const json = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    return parseJsonObject(json.choices?.[0]?.message?.content ?? "");
  } catch (error) {
    console.warn("[ai-autopilot] request error", error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export type AiTriageResult = {
  handled: boolean;
  status?: string;
  note?: string;
};

/**
 * Prüft eine Meldung per KI. Greift nur im Modus "ai_autopilot" mit API-Key.
 * Meldet derselbe Nutzer denselben Inhalt erneut, bleibt der Fall manuell.
 */
export async function triageReport(reportId: string): Promise<AiTriageResult> {
  const db = await adminDb();
  const cfg = await loadAiConfig(db);
  if (!cfg.enabled) return { handled: false, note: "KI-Autopilot ist nicht aktiv." };

  const { data: report, error: reportError } = await db
    .from("reports")
    .select("id,reporter_id,target_type,target_id,reason,note,evidence_url,status,admin_note")
    .eq("id", reportId)
    .maybeSingle();
  if (reportError || !report) return { handled: false, note: "Meldung nicht gefunden." };
  if (report.status !== "open") return { handled: false, note: "Meldung ist bereits abgeschlossen." };

  const { data: priorReports } = await db
    .from("reports")
    .select("id")
    .eq("reporter_id", report.reporter_id)
    .eq("target_type", report.target_type)
    .eq("target_id", report.target_id)
    .neq("id", report.id)
    .neq("status", "open")
    .limit(1);
  if (priorReports && priorReports.length > 0) {
    const note = "Vom Nutzer erneut gemeldet – manuelle Prüfung nötig.";
    await db.from("reports").update({ admin_note: note }).eq("id", report.id);
    return { handled: false, note };
  }

  let targetContext = "";
  if (report.target_type === "listing") {
    const { data: listing } = await db
      .from("listings")
      .select("title,description,category,price_cents,status,moderation_status")
      .eq("id", report.target_id)
      .maybeSingle();
    if (listing) {
      targetContext = [
        `Produkt: ${listing.title}`,
        `Kategorie: ${listing.category ?? "-"}`,
        `Preis (Cent): ${listing.price_cents}`,
        `Status: ${listing.status}/${listing.moderation_status}`,
        `Beschreibung: ${(listing.description ?? "").slice(0, 1200)}`,
      ].join("\n");
    }
  } else if (report.target_type === "shop") {
    const { data: shop } = await db
      .from("profiles")
      .select("display_name,handle,bio")
      .eq("id", report.target_id)
      .maybeSingle();
    if (shop) {
      targetContext = `Shop: ${shop.display_name ?? "?"} (@${shop.handle ?? "?"})\nBio: ${(shop.bio ?? "").slice(0, 800)}`;
    }
  }

  const system = [
    "Du bist der Moderations-Assistent von CreaHQ, einem deutschen Marktplatz für digitale Produkte.",
    "Bewerte die Meldung sachlich und vorsichtig. Antworte NUR mit einem JSON-Objekt:",
    '{"action":"dismiss"|"block_listing"|"escalate","note":"kurze Begründung auf Deutsch"}',
    'Regeln: "dismiss" nur bei eindeutig unbegründeten Meldungen. "block_listing" nur bei klaren Regel-/Rechtsverstößen (Urheberrecht, Betrug, verbotene Inhalte) UND nur wenn target_type listing ist. In allen Zweifelsfällen "escalate".',
  ].join("\n");
  const user = [
    `Meldung: Grund=${report.reason}, Notiz=${report.note ?? "-"}, Nachweis=${report.evidence_url ?? "-"}`,
    `Zieltyp: ${report.target_type}`,
    targetContext,
  ].join("\n");

  const result = await callAiJson(cfg.apiKey, system, user);
  if (!result) {
    const note = "KI-Prüfung fehlgeschlagen – manuelle Prüfung nötig.";
    await db.from("reports").update({ admin_note: note }).eq("id", report.id);
    return { handled: false, note };
  }

  const rawAction = String(result.action ?? "");
  const action = (REPORT_ACTIONS as readonly string[]).includes(rawAction) ? rawAction : "escalate";
  const note = String(result.note ?? "").trim().slice(0, 400) || "KI-Prüfung abgeschlossen.";
  const now = new Date().toISOString();

  if (action === "dismiss") {
    await db
      .from("reports")
      .update({
        status: "dismissed",
        admin_note: `KI: ${note}`.slice(0, 500),
        resolved_at: now,
        ai_handled: true,
      })
      .eq("id", report.id);
    return { handled: true, status: "dismissed", note };
  }

  if (action === "block_listing" && report.target_type === "listing") {
    const { error: listingError } = await db
      .from("listings")
      .update({
        moderation_status: "rejected",
        status: "draft",
        moderation_note: `KI: ${note}`.slice(0, 500),
        moderation_at: now,
      })
      .eq("id", report.target_id);
    if (!listingError) {
      await db
        .from("reports")
        .update({
          status: "resolved",
          admin_note: `KI: Produkt gesperrt – ${note}`.slice(0, 500),
          resolved_at: now,
          ai_handled: true,
        })
        .eq("id", report.id);
      return { handled: true, status: "resolved", note };
    }
  }

  const manualNote = `KI: manuelle Prüfung nötig – ${note}`.slice(0, 500);
  await db.from("reports").update({ admin_note: manualNote }).eq("id", report.id);
  return { handled: false, note: manualNote };
}

async function findSupportSenderId(db: AdminDb, excludeIds: string[]): Promise<string | null> {
  const { data: roleRows, error: roleError } = await db
    .from("user_roles")
    .select("user_id,role")
    .in("role", ["founder", "admin"])
    .limit(100);
  if (roleError || !roleRows?.length) return null;
  const roleById = new Map<string, string>();
  for (const row of roleRows) {
    const current = roleById.get(row.user_id);
    if (current !== "founder") roleById.set(row.user_id, String(row.role));
  }
  const candidateIds = [...roleById.keys()].filter((id) => !excludeIds.includes(id));
  if (!candidateIds.length) return null;
  const { data: profiles, error: profilesError } = await db
    .from("profiles")
    .select("id,banned,suspended_until")
    .in("id", candidateIds);
  if (profilesError) return null;
  const active = (profiles ?? []).filter(
    (profile) => !profile.banned && (!profile.suspended_until || new Date(profile.suspended_until) <= new Date()),
  );
  active.sort((a, b) => Number(roleById.get(b.id) === "founder") - Number(roleById.get(a.id) === "founder"));
  return active[0]?.id ?? null;
}

/**
 * Prüft einen eskalierten Bestellfall per KI und antwortet im Bestell-Chat.
 * Meldet der Käufer nach einem abgeschlossenen Fall erneut, bleibt der neue Fall manuell.
 */
export async function triageDispute(disputeId: string): Promise<AiTriageResult> {
  const db = await adminDb();
  const cfg = await loadAiConfig(db);
  if (!cfg.enabled) return { handled: false, note: "KI-Autopilot ist nicht aktiv." };

  const { data: dispute, error: disputeError } = await db
    .from("disputes")
    .select("id,order_id,opened_by,seller_id,conversation_id,reason,status,created_at")
    .eq("id", disputeId)
    .maybeSingle();
  if (disputeError || !dispute) return { handled: false, note: "Bestellfall nicht gefunden." };
  if (dispute.status !== "investigating" || !dispute.conversation_id || !dispute.seller_id) {
    return { handled: false, note: "Bestellfall ist nicht eskaliert." };
  }

  const { data: previousDisputes } = await db
    .from("disputes")
    .select("id")
    .eq("order_id", dispute.order_id)
    .eq("seller_id", dispute.seller_id)
    .eq("opened_by", dispute.opened_by)
    .neq("id", dispute.id)
    .in("status", ["resolved_buyer", "resolved_seller", "closed"])
    .limit(1);
  if (previousDisputes && previousDisputes.length > 0) {
    const note = "Nutzer hat erneut gemeldet – manuelle Prüfung nötig.";
    await db.from("disputes").update({ resolution_note: note }).eq("id", dispute.id);
    return { handled: false, note };
  }

  const { data: messages, error: messagesError } = await db
    .from("messages")
    .select("sender_id,body,created_at,kind")
    .eq("conversation_id", dispute.conversation_id)
    .order("created_at", { ascending: true })
    .limit(200);
  if (messagesError) return { handled: false, note: "Chatverlauf konnte nicht geladen werden." };

  const userIds = [...new Set([
    dispute.opened_by,
    dispute.seller_id,
    ...(messages ?? []).map((message) => message.sender_id),
  ])];
  const { data: profiles } = await db.from("profiles").select("id,display_name,handle").in("id", userIds);
  const nameById = new Map((profiles ?? []).map((profile) => [
    profile.id,
    profile.display_name || (profile.handle ? `@${profile.handle}` : "Nutzer:in"),
  ]));
  const transcript = (messages ?? [])
    .slice(-40)
    .map((message) => {
      const role = message.sender_id === dispute.opened_by
        ? "Käufer"
        : message.sender_id === dispute.seller_id
          ? "Verkäufer"
          : "CreaHQ";
      const name = nameById.get(message.sender_id) ?? role;
      return `${role} (${name}): ${message.body}`;
    })
    .join("\n")
    .slice(-9000);

  const system = [
    "Du bist der Streitschlichter von CreaHQ, einem deutschen Marktplatz für digitale Produkte.",
    "Der Käufer hat ein Bestellproblem gemeldet, der Verkäufer hat geantwortet und der Käufer ist mit der Lösung nicht zufrieden.",
    "Prüfe den Fall anhand des Chatverlaufs. Antworte NUR mit einem JSON-Objekt:",
    '{"decision":"buyer"|"seller"|"needs_human","reply":"Antwort an Käufer und Verkäufer auf Deutsch, max. 600 Zeichen","note":"kurze Begründung für das Admin-Panel"}',
    'Regeln: "buyer" wenn der Käufer klar im Recht ist (Datei/Produkt nicht geliefert, defekt, falsch oder deutlich nicht wie beschrieben). "seller" wenn der Verkäufer nachweislich geliefert hat, eine Lösung angeboten hat oder der Anspruch unbegründet ist. Sonst "needs_human".',
    "Nenne keine konkreten Rückerstattungsbeträge und mache keine Rechtsversprechen. Schreibe freundlich und klar, was jetzt passiert.",
  ].join("\n");
  const user = [
    `Bestellnummer: #${dispute.order_id.slice(0, 8)}`,
    `Problembeschreibung: ${dispute.reason.slice(0, 2500)}`,
    "Chatverlauf:",
    transcript,
  ].join("\n");

  const result = await callAiJson(cfg.apiKey, system, user);
  if (!result) {
    const note = "KI-Prüfung fehlgeschlagen – manuelle Prüfung nötig.";
    await db.from("disputes").update({ resolution_note: note }).eq("id", dispute.id);
    return { handled: false, note };
  }

  const rawDecision = String(result.decision ?? "");
  const decision = (DISPUTE_DECISIONS as readonly string[]).includes(rawDecision) ? rawDecision : "needs_human";
  const noteText = String(result.note ?? "").trim().slice(0, 400) || "KI-Prüfung abgeschlossen.";

  if (decision === "needs_human") {
    const note = `KI: manuelle Prüfung nötig – ${noteText}`.slice(0, 500);
    await db.from("disputes").update({ resolution_note: note }).eq("id", dispute.id);
    return { handled: false, note };
  }

  const supportId = await findSupportSenderId(db, [dispute.opened_by, dispute.seller_id]);
  if (!supportId) {
    const note = "KI-Antwort nicht möglich: kein aktives Support-Konto gefunden.";
    await db.from("disputes").update({ resolution_note: note }).eq("id", dispute.id);
    return { handled: false, note };
  }

  const reply = String(result.reply ?? "").trim().slice(0, 1500) || noteText;
  const body = `CreaHQ Prüfung: ${reply}`;
  const { error: messageError } = await db.from("messages").insert({
    conversation_id: dispute.conversation_id,
    sender_id: supportId,
    body,
  });
  if (messageError) {
    const note = "KI-Antwort konnte nicht im Chat gesendet werden – manuelle Prüfung nötig.";
    await db.from("disputes").update({ resolution_note: note }).eq("id", dispute.id);
    return { handled: false, note };
  }
  await db
    .from("conversations")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", dispute.conversation_id);

  const newStatus = decision === "buyer" ? "resolved_buyer" : "resolved_seller";
  const { error: updateError } = await db
    .from("disputes")
    .update({
      status: newStatus,
      resolution_note: `KI: ${noteText}`.slice(0, 500),
      resolved_at: new Date().toISOString(),
      ai_handled: true,
    })
    .eq("id", dispute.id);
  if (updateError) {
    console.warn("[ai-autopilot] dispute update failed", updateError.message);
    return { handled: false, note: "KI-Antwort gesendet, aber Fallstatus konnte nicht gesetzt werden." };
  }

  const recipientIds = [...new Set([dispute.opened_by, dispute.seller_id])].filter((id) => id !== supportId);
  if (recipientIds.length) {
    const { error: notificationError } = await db.from("notifications").insert(
      recipientIds.map((userId) => ({
        user_id: userId,
        category: "message",
        title: "Antwort von CreaHQ",
        body: "CreaHQ hat einen Bestellfall geprüft und im Chat geantwortet.",
        link: `/nachrichten?c=${encodeURIComponent(dispute.conversation_id!)}`,
      })),
    );
    if (notificationError) console.warn("[ai-autopilot] notification failed", notificationError.message);
  }

  return { handled: true, status: newStatus, note: noteText };
}

export type AiContactReplyResult = {
  replied: boolean;
  status?: string;
  note?: string;
};

/**
 * Beantwortet ein Kontakt-Anliegen per KI im Support-Chat, wenn der KI-Autopilot aktiv ist.
 * Greift nur für den ersten Eingang: gibt es schon eine Antwort, bleibt der Chat beim Team.
 */
export async function replyToContactMessage(contactMessageId: string): Promise<AiContactReplyResult> {
  const db = await adminDb();
  const cfg = await loadAiConfig(db);
  if (!cfg.enabled) return { replied: false, note: "KI-Autopilot ist nicht aktiv." };

  const { data: contact, error: contactError } = await db
    .from("contact_messages")
    .select("id,sender_id,conversation_id,message,name,handled,status")
    .eq("id", contactMessageId)
    .maybeSingle();
  if (contactError || !contact) return { replied: false, note: "Kontakt-Nachricht nicht gefunden." };
  if (contact.handled || contact.status === "closed") {
    return { replied: false, note: "Anliegen ist bereits abgeschlossen." };
  }
  if (!contact.sender_id || !contact.conversation_id) {
    return { replied: false, note: "Kein Support-Chat vorhanden." };
  }

  const { data: existingReply, error: replyError } = await db
    .from("messages")
    .select("id")
    .eq("conversation_id", contact.conversation_id)
    .neq("sender_id", contact.sender_id)
    .limit(1);
  if (replyError) return { replied: false, note: "Chatverlauf konnte nicht geprüft werden." };
  if (existingReply && existingReply.length > 0) {
    return { replied: false, note: "Es gibt bereits eine Antwort." };
  }

  const supportId = await findSupportSenderId(db, [contact.sender_id]);
  if (!supportId) return { replied: false, note: "Kein aktives Support-Konto gefunden." };

  const { data: history } = await db
    .from("messages")
    .select("sender_id,body")
    .eq("conversation_id", contact.conversation_id)
    .order("created_at", { ascending: true })
    .limit(20);
  const transcript = (history ?? [])
    .map((message) => `${message.sender_id === contact.sender_id ? "Nutzer" : "CreaHQ"}: ${message.body}`)
    .join("\n")
    .slice(-6000);

  const system = [
    "Du bist der Support-Assistent von CreaHQ, einem deutschen Marktplatz für digitale Produkte und Creator-Assets.",
    "Antworte freundlich, kurz und auf Deutsch. Antworte NUR mit einem JSON-Objekt:",
    '{"reply":"Antwort an den Nutzer, max. 700 Zeichen","needs_human":true|false}',
    "Du darfst allgemeine Fragen zu Kauf, Downloads, Nachrichten, Shops, Gebühren und Konto beantworten.",
    "Du darfst keine Erstattungen zusagen, keine Konten sperren, keine Zahlungen prüfen und keine rechtsverbindlichen Aussagen machen.",
    "Wenn du das Problem nicht sicher lösen kannst, setze needs_human=true und schreibe, dass sich das CreaHQ-Team persönlich meldet. Erfinde keine Fakten.",
  ].join("\n");
  const user = [
    `Name: ${contact.name}`,
    `Anliegen: ${contact.message.slice(0, 2500)}`,
    transcript ? `Bisheriger Chat:\n${transcript}` : "Noch kein weiterer Chatverlauf.",
  ].join("\n");

  const result = await callAiJson(cfg.apiKey, system, user);
  if (!result) return { replied: false, note: "KI-Antwort fehlgeschlagen – manuelle Prüfung nötig." };
  const reply = String(result.reply ?? "").trim().slice(0, 1500);
  if (!reply) return { replied: false, note: "KI hat keine Antwort erstellt – manuelle Prüfung nötig." };

  const { error: messageError } = await db.from("messages").insert({
    conversation_id: contact.conversation_id,
    sender_id: supportId,
    body: reply,
  });
  if (messageError) {
    console.warn("[ai-autopilot] contact reply insert failed", messageError.message);
    return { replied: false, note: "KI-Antwort konnte nicht gesendet werden." };
  }

  await db
    .from("conversations")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", contact.conversation_id);
  await db
    .from("contact_messages")
    .update({ status: "chat", handled: false })
    .eq("id", contact.id);

  return { replied: true, status: "chat", note: result.needs_human === true ? "KI hat geantwortet und an das Team verwiesen." : "KI hat geantwortet." };
}

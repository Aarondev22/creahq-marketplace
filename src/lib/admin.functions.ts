import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { isProActive } from "@/lib/shopTheme";
import { validateRoleChange } from "@/lib/security-rules";
import { PRODUCT_CATEGORIES, getProductCategory } from "@/lib/categories";
import { normalizeContactStatus, type ContactStatus } from "@/lib/contact-rules";

type Ctx = { supabase: SupabaseClient<Database>; userId: string };
export type AdminCtx = Ctx;

export async function assertAdmin(context: Ctx) {
  const { data: profile, error: profileError } = await context.supabase
    .from("profiles")
    .select("banned,suspended_until")
    .eq("id", context.userId)
    .maybeSingle();
  if (profileError) throw new Error("Dein Kontostatus konnte nicht geprüft werden.");
  if (!profile || profile.banned || (profile.suspended_until && new Date(profile.suspended_until) > new Date())) {
    throw new Error("Dein Konto ist derzeit pausiert oder gesperrt.");
  }

  const { data, error } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
  if (error) throw new Error("Deine Admin-Berechtigung konnte nicht geprüft werden.");
  const roles = (data ?? []).map((r: { role: string }) => r.role);
  if (!roles.includes("admin") && !roles.includes("founder")) {
    throw new Error("Nur Admins dürfen das.");
  }
  return roles as string[];
}

export type AdminReport = {
  id: string;
  target_type: string;
  target_id: string;
  reason: string;
  note: string | null;
  evidence_url: string | null;
  status: string;
  admin_note: string | null;
  resolved_at: string | null;
  created_at: string;
  ai_handled: boolean;
  target_handle: string | null;
  target_user_id: string | null;
};

export type AdminContactMessage = {
  id: string;
  name: string;
  email: string;
  message: string;
  handled: boolean;
  created_at: string;
  sender_id: string | null;
  conversation_id: string | null;
  status: ContactStatus;
  topic: string | null;
  priority: string;
};

export function sortContactMessages<T extends { priority: string; created_at: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const aHigh = a.priority === "high" ? 1 : 0;
    const bHigh = b.priority === "high" ? 1 : 0;
    if (aHigh !== bHigh) return bHigh - aHigh;
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  });
}

export type AdminEscalatedDispute = {
  id: string;
  order_id: string;
  seller_id: string;
  conversation_id: string;
  reason: string;
  created_at: string;
  resolution_note: string | null;
  buyer_name: string;
  seller_name: string;
  messages: { id: string; sender_name: string; body: string; created_at: string }[];
};

export const listEscalatedDisputes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminEscalatedDispute[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: disputes, error } = await supabaseAdmin
      .from("disputes")
      .select("id,order_id,opened_by,seller_id,conversation_id,reason,created_at,resolution_note")
      .eq("status", "investigating")
      .not("conversation_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error("Eskalierte Bestellfälle konnten nicht geladen werden.");
    if (!disputes?.length) return [];

    const conversations = disputes.flatMap((dispute) =>
      dispute.conversation_id ? [dispute.conversation_id] : [],
    );
    const { data: messages, error: messagesError } = await supabaseAdmin
      .from("messages")
      .select("id,conversation_id,sender_id,body,created_at")
      .in("conversation_id", conversations)
      .order("created_at", { ascending: true })
      .limit(2000);
    if (messagesError) throw new Error("Der Bestell-Chat konnte nicht geladen werden.");

    const userIds = [...new Set([
      ...disputes.flatMap((dispute) => [dispute.opened_by, dispute.seller_id ?? ""]),
      ...(messages ?? []).map((message) => message.sender_id),
    ].filter(Boolean))];
    const { data: profiles, error: profilesError } = await supabaseAdmin
      .from("profiles")
      .select("id,display_name,handle")
      .in("id", userIds);
    if (profilesError) throw new Error("Die Beteiligten konnten nicht geladen werden.");
    const names = new Map((profiles ?? []).map((profile) => [
      profile.id,
      profile.display_name || (profile.handle ? `@${profile.handle}` : "Nutzer:in"),
    ]));
    const byConversation = new Map<string, AdminEscalatedDispute["messages"]>();
    for (const message of messages ?? []) {
      const current = byConversation.get(message.conversation_id) ?? [];
      current.push({
        id: message.id,
        sender_name: names.get(message.sender_id) ?? "Nutzer:in",
        body: message.body,
        created_at: message.created_at,
      });
      byConversation.set(message.conversation_id, current);
    }

    return disputes.flatMap((dispute) => {
      if (!dispute.seller_id || !dispute.conversation_id) return [];
      return [{
        id: dispute.id,
        order_id: dispute.order_id,
        seller_id: dispute.seller_id,
        conversation_id: dispute.conversation_id,
        reason: dispute.reason,
        created_at: dispute.created_at,
        resolution_note: dispute.resolution_note ?? null,
        buyer_name: names.get(dispute.opened_by) ?? "Nutzer:in",
        seller_name: names.get(dispute.seller_id) ?? "Nutzer:in",
        messages: byConversation.get(dispute.conversation_id) ?? [],
      }];
    });
  });

export const replyToOrderDispute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { disputeId: string; body: string }) => {
    const disputeId = String(input?.disputeId ?? "");
    const body = String(input?.body ?? "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(disputeId)) {
      throw new Error("Ungültiger Bestellfall.");
    }
    if (!body || body.length > 4000) throw new Error("Die Antwort muss zwischen 1 und 4.000 Zeichen enthalten.");
    return { disputeId, body };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: dispute, error: disputeError } = await supabaseAdmin
      .from("disputes")
      .select("conversation_id,opened_by,seller_id")
      .eq("id", data.disputeId)
      .eq("status", "investigating")
      .maybeSingle();
    if (disputeError || !dispute?.conversation_id) throw new Error("Der eskalierte Bestellfall ist nicht mehr offen.");

    const { error: messageError } = await supabaseAdmin.from("messages").insert({
      conversation_id: dispute.conversation_id,
      sender_id: (context as Ctx).userId,
      body: data.body,
    });
    if (messageError) throw new Error("Die Antwort konnte nicht gespeichert werden.");
    const { error: conversationError } = await supabaseAdmin
      .from("conversations")
      .update({ last_message_at: new Date().toISOString() })
      .eq("id", dispute.conversation_id);
    if (conversationError) throw new Error("Die Antwort wurde gespeichert, aber der Chat-Zeitstempel konnte nicht aktualisiert werden.");

    const recipients = [...new Set([dispute.opened_by, dispute.seller_id].filter((id): id is string => !!id && id !== (context as Ctx).userId))];
    if (recipients.length) {
      const { error: notificationError } = await supabaseAdmin.from("notifications").insert(
        recipients.map((userId) => ({
          user_id: userId,
          category: "message",
          title: "Antwort von CreaHQ",
          body: "CreaHQ hat auf einen Bestellfall geantwortet.",
          link: `/nachrichten?c=${encodeURIComponent(dispute.conversation_id!)}`,
        })),
      );
      if (notificationError) console.warn("Order dispute reply notifications could not be created.", notificationError);
    }
    return { ok: true };
  });

export const listContactMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminContactMessage[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("contact_messages")
      .select("id,name,email,message,handled,created_at,sender_id,conversation_id,status,topic,priority")
      .order("handled", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) {
      const fallback = await supabaseAdmin
        .from("contact_messages")
        .select("id,name,email,message,handled,created_at,sender_id,conversation_id")
        .order("handled", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(200);
      if (fallback.error) throw new Error("Kontakt-Nachrichten konnten nicht geladen werden.");
      return sortContactMessages(
        (fallback.data ?? []).map((row) => ({
          ...row,
          status: normalizeContactStatus(null, row.handled),
          topic: null,
          priority: "normal",
        })),
      ) as AdminContactMessage[];
    }
    return sortContactMessages(
      (data ?? []).map((row) => ({
        ...row,
        status: normalizeContactStatus(row.status, row.handled),
        topic: row.topic ?? null,
        priority: row.priority === "high" ? "high" : "normal",
      })),
    ) as AdminContactMessage[];
  });

export type AdminArchivedConversation = {
  id: string;
  buyer_name: string;
  seller_name: string;
  listing_title: string | null;
  latest_message: string | null;
  latest_message_at: string | null;
  buyer_deleted_at: string | null;
  seller_deleted_at: string | null;
  purge_after: string | null;
};

export const listArchivedConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminArchivedConversation[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: conversations, error } = await supabaseAdmin
      .from("conversations")
      .select("id,buyer_id,seller_id,listing_id,buyer_deleted_at,seller_deleted_at")
      .or("buyer_deleted_at.not.is.null,seller_deleted_at.not.is.null")
      .order("updated_at", { ascending: false })
      .limit(200);
    if (error) throw new Error("Chat-Papierkorb konnte nicht geladen werden.");
    if (!conversations?.length) return [];

    const userIds = [...new Set(conversations.flatMap((item) => [item.buyer_id, item.seller_id]))];
    const listingIds = [...new Set(conversations.map((item) => item.listing_id).filter((id): id is string => !!id))];
    const conversationIds = conversations.map((item) => item.id);
    const [profilesResult, listingsResult, messagesResult] = await Promise.all([
      supabaseAdmin.from("profiles").select("id,display_name").in("id", userIds),
      listingIds.length
        ? supabaseAdmin.from("listings").select("id,title").in("id", listingIds)
        : Promise.resolve({ data: [], error: null }),
      supabaseAdmin
        .from("messages")
        .select("conversation_id,body,created_at")
        .in("conversation_id", conversationIds)
        .order("created_at", { ascending: false })
        .limit(1000),
    ]);
    if (profilesResult.error || listingsResult.error || messagesResult.error) {
      throw new Error("Chat-Papierkorb konnte nicht vollständig geladen werden.");
    }

    const profileNames = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile.display_name ?? "Nutzer:in"]));
    const listingTitles = new Map((listingsResult.data ?? []).map((listing) => [listing.id, listing.title]));
    const latestMessages = new Map<string, { body: string; created_at: string }>();
    for (const message of messagesResult.data ?? []) {
      if (!latestMessages.has(message.conversation_id)) latestMessages.set(message.conversation_id, message);
    }

    return conversations.map((conversation) => {
      const lastMessage = latestMessages.get(conversation.id);
      const buyerDeletedAt = conversation.buyer_deleted_at;
      const sellerDeletedAt = conversation.seller_deleted_at;
      const retentionStart = buyerDeletedAt && sellerDeletedAt
        ? Math.max(Date.parse(buyerDeletedAt), Date.parse(sellerDeletedAt))
        : null;
      return {
        id: conversation.id,
        buyer_name: profileNames.get(conversation.buyer_id) ?? "Nutzer:in",
        seller_name: profileNames.get(conversation.seller_id) ?? "Nutzer:in",
        listing_title: conversation.listing_id ? listingTitles.get(conversation.listing_id) ?? null : null,
        latest_message: lastMessage?.body ?? null,
        latest_message_at: lastMessage?.created_at ?? null,
        buyer_deleted_at: buyerDeletedAt,
        seller_deleted_at: sellerDeletedAt,
        purge_after: retentionStart === null ? null : new Date(retentionStart + 30 * 86_400_000).toISOString(),
      };
    });
  });

export const markContactMessageHandled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => {
    const id = String(d?.id ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error("Ungültige Nachrichten-ID.");
    }
    return { id };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("contact_messages")
      .update({ handled: true, status: "closed" })
      .eq("id", data.id);
    if (error) {
      const fallback = await supabaseAdmin
        .from("contact_messages")
        .update({ handled: true })
        .eq("id", data.id);
      if (fallback.error) throw new Error("Nachricht konnte nicht als erledigt markiert werden.");
    }
    return { ok: true };
  });

export const prepareContactReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { contactMessageId: string }) => {
    const contactMessageId = String(input?.contactMessageId ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(contactMessageId)) {
      throw new Error("Ungültige Nachrichten-ID.");
    }
    return { contactMessageId };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: contact, error: contactError } = await supabaseAdmin
      .from("contact_messages")
      .select("id,sender_id,message,conversation_id")
      .eq("id", data.contactMessageId)
      .maybeSingle();
    if (contactError || !contact) throw new Error("Kontakt-Nachricht wurde nicht gefunden.");
    if (!contact.sender_id) throw new Error("Gastnachrichten können nur per E-Mail beantwortet werden.");

    const adminId = (context as Ctx).userId;
    if (contact.sender_id === adminId) {
      throw new Error("Das ist deine eigene Kontaktnachricht – antworte per E-Mail.");
    }

    let conversationId: string | undefined = contact.conversation_id ?? undefined;
    if (conversationId) {
      const { data: existingConversation, error: existingConversationError } = await supabaseAdmin
        .from("conversations")
        .select("id")
        .eq("id", conversationId)
        .eq("buyer_id", contact.sender_id)
        .maybeSingle();
      if (existingConversationError || !existingConversation) conversationId = undefined;
    }
    if (!conversationId) {
      const { data: existing, error: existingError } = await supabaseAdmin
        .from("conversations")
        .select("id")
        .is("listing_id", null)
        .eq("buyer_id", contact.sender_id)
        .eq("seller_id", adminId)
        .is("buyer_deleted_at", null)
        .is("seller_deleted_at", null)
        .maybeSingle();
      if (existingError) throw new Error("Der Chat konnte nicht geladen werden.");
      conversationId = existing?.id;
      if (!conversationId) {
        const { data: created, error: createError } = await supabaseAdmin
          .from("conversations")
          .insert({ listing_id: null, buyer_id: contact.sender_id, seller_id: adminId })
          .select("id")
          .single();
        if (createError && createError.code !== "23505") throw new Error("Der Antwort-Chat konnte nicht erstellt werden.");
        if (created) conversationId = created.id;
        else {
          const { data: raced, error: raceError } = await supabaseAdmin
            .from("conversations")
            .select("id")
            .is("listing_id", null)
            .eq("buyer_id", contact.sender_id)
            .eq("seller_id", adminId)
            .is("buyer_deleted_at", null)
            .is("seller_deleted_at", null)
            .maybeSingle();
          if (raceError || !raced) throw new Error("Der Antwort-Chat konnte nicht geladen werden.");
          conversationId = raced.id;
        }
      }
    }
    if (!conversationId) throw new Error("Der Antwort-Chat konnte nicht geladen werden.");

    const { data: originalMessage, error: originalError } = await supabaseAdmin
      .from("messages")
      .select("id")
      .eq("conversation_id", conversationId)
      .eq("sender_id", contact.sender_id)
      .eq("body", contact.message)
      .maybeSingle();
    if (originalError) throw new Error("Der Kontaktverlauf konnte nicht geprüft werden.");
    if (!originalMessage) {
      const { error: insertError } = await supabaseAdmin.from("messages").insert({
        conversation_id: conversationId,
        sender_id: contact.sender_id,
        body: contact.message,
      });
      if (insertError) throw new Error("Die ursprüngliche Nachricht konnte nicht zum Chat hinzugefügt werden.");
    }
    const { error: linkError } = await supabaseAdmin
      .from("contact_messages")
      .update({ conversation_id: conversationId, status: "chat" })
      .eq("id", contact.id);
    if (linkError) {
      const fallback = await supabaseAdmin
        .from("contact_messages")
        .update({ conversation_id: conversationId })
        .eq("id", contact.id);
      if (fallback.error) throw new Error("Der Chat konnte nicht mit der Kontakt-Nachricht verknüpft werden.");
    }
    await supabaseAdmin
      .from("contact_messages")
      .update({ status: "chat" })
      .eq("id", contact.id)
      .eq("handled", false);
    return { conversationId };
  });

export const listReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { state: "open" | "closed" }) => ({
    state: d?.state === "closed" ? "closed" as const : "open" as const,
  }))
  .handler(async ({ data: input, context }): Promise<AdminReport[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let query = supabaseAdmin
      .from("reports")
      .select("id,target_type,target_id,reason,note,evidence_url,status,admin_note,resolved_at,created_at,ai_handled")
      .order("created_at", { ascending: false })
      .limit(100);
    query = input.state === "open" ? query.eq("status", "open") : query.neq("status", "open");
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const shopIds = [...new Set((data ?? []).filter((report) => report.target_type === "shop").map((report) => report.target_id))];
    const listingIds = [...new Set((data ?? []).filter((report) => report.target_type === "listing").map((report) => report.target_id))];
    const [{ data: shops, error: shopsError }, { data: listings, error: listingsError }] = await Promise.all([
      shopIds.length
        ? supabaseAdmin.from("profiles").select("id,handle").in("id", shopIds)
        : Promise.resolve({ data: [], error: null }),
      listingIds.length
        ? supabaseAdmin.from("listings").select("id,seller_id").in("id", listingIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (shopsError) throw new Error(shopsError.message);
    if (listingsError) throw new Error(listingsError.message);
    const handleById = new Map((shops ?? []).map((shop) => [shop.id, shop.handle]));
    const sellerByListingId = new Map((listings ?? []).map((listing) => [listing.id, listing.seller_id]));
    return (data ?? []).map((report) => ({
      ...report,
      target_handle: report.target_type === "shop" ? handleById.get(report.target_id) ?? null : null,
      target_user_id: report.target_type === "shop"
        ? report.target_id
        : report.target_type === "listing"
          ? sellerByListingId.get(report.target_id) ?? null
          : null,
    })) as AdminReport[];
  });

export const resolveReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; status: "resolved" | "dismissed"; adminNote?: string }) => ({
    id: String(d.id),
    status: d.status === "dismissed" ? ("dismissed" as const) : ("resolved" as const),
    adminNote: d.adminNote ? String(d.adminNote).slice(0, 500) : null,
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("reports")
      .update({
        status: data.status,
        admin_note: data.adminNote,
        resolved_at: new Date().toISOString(),
        resolved_by: (context as Ctx).userId,
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export type AdminListing = {
  id: string;
  title: string;
  seller_id: string;
  seller_handle: string | null;
  seller_name: string | null;
  moderation_status: string;
  moderation_note: string | null;
  moderation_at: string | null;
  paused_until?: string | null;
  status: string;
  cover_url: string | null;
  created_at: string;
};

export const listModerationQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminListing[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    const rows: Omit<AdminListing, "seller_handle" | "seller_name">[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabaseAdmin
        .from("listings")
        .select("id,title,seller_id,moderation_status,moderation_note,moderation_at,paused_until,status,cover_url,created_at")
        .or(`moderation_status.eq.pending,moderation_status.eq.rejected,status.neq.published,and(pause_reason.eq.admin_paused,paused_until.gt.${now})`)
        .order("created_at", { ascending: false })
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    const sellerIds = [...new Set(rows.map((listing) => listing.seller_id))];
    const profiles: { id: string; handle: string | null; display_name: string | null }[] = [];
    for (let index = 0; index < sellerIds.length; index += 500) {
      const { data: batch, error } = await supabaseAdmin
        .from("profiles")
        .select("id,handle,display_name")
        .in("id", sellerIds.slice(index, index + 500));
      if (error) throw new Error(error.message);
      profiles.push(...(batch ?? []));
    }
    const profilesById = new Map(profiles.map((profile) => [profile.id, profile]));
    return rows.map((listing) => {
      const profile = profilesById.get(listing.seller_id);
      return {
        ...listing,
        seller_handle: profile?.handle ?? null,
        seller_name: profile?.display_name ?? null,
      };
    });
  });

export const moderateListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; moderation_status: "approved" | "rejected"; moderation_note?: string }) => ({
    id: String(d.id),
    moderation_status: d.moderation_status === "rejected" ? ("rejected" as const) : ("approved" as const),
    moderation_note: d.moderation_note ? String(d.moderation_note).slice(0, 500) : null,
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: listing, error: listingError } = await supabaseAdmin
      .from("listings")
      .select("kind")
      .eq("id", data.id)
      .maybeSingle();
    if (listingError) throw new Error("Produktstatus konnte nicht geprüft werden.");
    if (!listing) throw new Error("Produkt nicht gefunden.");
    if (data.moderation_status === "approved" && listing.kind !== "digital" && listing.kind !== "service") {
      throw new Error("Dieses Angebot kann nicht freigegeben werden.");
    }
    const { error } = await supabaseAdmin
      .from("listings")
      .update(
        data.moderation_status === "approved"
          ? {
              moderation_status: "approved",
              status: "published",
              moderation_note: null,
              pause_reason: null,
              paused_until: null,
              moderation_at: new Date().toISOString(),
            }
          : {
              moderation_status: "rejected",
              status: "draft",
              moderation_note: data.moderation_note,
              pause_reason: null,
              paused_until: null,
              moderation_at: new Date().toISOString(),
            },
      )
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export type AdminUser = {
  id: string;
  display_name: string | null;
  handle: string | null;
  banned: boolean;
  is_pro: boolean;
  pro_expires_at: string | null;
  is_verified: boolean;
  suspended_until: string | null;
  roles: string[];
  is_founding_creator: boolean;
};

export const searchUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { q?: string }) => ({ q: String(d?.q ?? "").trim().slice(0, 80) }))
  .handler(async ({ data, context }): Promise<AdminUser[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let query = supabaseAdmin
      .from("profiles")
      .select("id,display_name,handle,banned,is_pro,is_verified,pro_expires_at,suspended_until,created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (data.q) {
      const like = `%${data.q.replace(/[%_,()]/g, "")}%`;
      query = query.or(`display_name.ilike.${like},handle.ilike.${like}`);
    }
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    const ids = (rows ?? []).map((r) => r.id);
    const { data: roleRows } = ids.length
      ? await supabaseAdmin.from("user_roles").select("user_id,role").in("user_id", ids)
      : { data: [] as { user_id: string; role: string }[] };
    const foundingResult = ids.length
      ? await supabaseAdmin.from("founding_creators").select("user_id").in("user_id", ids)
      : { data: [] as { user_id: string }[], error: null };
    const foundingIds = new Set(foundingResult.error ? [] : (foundingResult.data ?? []).map((row) => row.user_id));
    return (rows ?? []).map((r) => ({
      ...r,
      is_pro: isProActive(r.is_pro, r.pro_expires_at),
      roles: (roleRows ?? []).filter((x) => x.user_id === r.id).map((x) => String(x.role)),
      is_founding_creator: foundingIds.has(r.id),
    })) as AdminUser[];
  });

export const banUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; ban: boolean }) => ({ userId: String(d.userId), ban: Boolean(d.ban) }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    if (data.userId === (context as Ctx).userId) throw new Error("Du kannst dich nicht selbst sperren.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ banned: data.ban, suspended_until: null })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const pauseUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; days?: number; hours?: number }) => {
    const durationHours = d.hours === undefined ? Number(d.days) * 24 : Number(d.hours);
    if (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > 24 * 365) {
      throw new Error("Pausendauer muss zwischen 1 Stunde und 365 Tagen liegen.");
    }
    return { userId: String(d.userId), durationHours };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    if (data.userId === (context as Ctx).userId) throw new Error("Du kannst dich nicht selbst pausieren.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("suspended_until")
      .eq("id", data.userId)
      .maybeSingle();
    if (profileError) throw new Error(profileError.message);
    if (!profile) throw new Error("Nutzer nicht gefunden.");
    const now = Date.now();
    const existingEnd = profile.suspended_until ? new Date(profile.suspended_until).getTime() : now;
    const until = new Date(Math.max(now, existingEnd) + data.durationHours * 60 * 60 * 1000).toISOString();
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ banned: false, suspended_until: until })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);
    return { suspended_until: until };
  });

export const clearUserPause = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string }) => ({ userId: String(d.userId) }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    if (data.userId === (context as Ctx).userId) throw new Error("Du kannst deine eigene Pause nicht beenden.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ suspended_until: null })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const warnUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; note?: string }) => ({
    userId: String(d.userId),
    note: d?.note ? String(d.note).slice(0, 500) : null,
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    if (data.userId === (context as Ctx).userId) throw new Error("Du kannst dich nicht selbst warnen.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const body = data.note ? `Warnung von CreaHQ: ${data.note}` : "Du hast eine Verwarnung von CreaHQ erhalten. Bitte halte dich an die Regeln.";
    const { error } = await supabaseAdmin.from("notifications").insert({
      user_id: data.userId,
      category: "system",
      title: "Verwarnung",
      body: body.slice(0, 500),
      link: "/dashboard",
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const toggleUserRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { targetUserId: string; role: string; action: "add" | "remove" }) => {
    const allowedRoles = ["buyer", "seller", "admin", "founder", "beta_tester"] as const;
    if (!allowedRoles.includes(d.role as (typeof allowedRoles)[number])) throw new Error("Ungültige Rolle.");
    if (d.action !== "add" && d.action !== "remove") throw new Error("Ungültige Aktion.");
    return {
      targetUserId: String(d.targetUserId),
      role: d.role as (typeof allowedRoles)[number],
      action: d.action,
    };
  })
  .handler(async ({ data, context }) => {
    const callerRoles = await assertAdmin(context as Ctx);
    const me = (context as Ctx).userId;
    const { role, action } = validateRoleChange({
      callerRoles,
      actorId: me,
      targetUserId: data.targetUserId,
      role: data.role,
      action: data.action,
    });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (action === "add") {
      const { error } = await supabaseAdmin
        .from("user_roles")
        .upsert({ user_id: data.targetUserId, role }, { onConflict: "user_id,role" });
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabaseAdmin
        .from("user_roles")
        .delete()
        .eq("user_id", data.targetUserId)
        .eq("role", role);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export type AdminListingFull = AdminListing & { price_cents: number; currency: string; category: string | null };

function parseCategorySlugs(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const allowed = new Set(PRODUCT_CATEGORIES.map((category) => category.slug));
  return [...new Set(input.map((value) => String(value)).filter((value) => allowed.has(value as (typeof PRODUCT_CATEGORIES)[number]["slug"])))];
}

export type AdminListingPage = {
  items: AdminListingFull[];
  total: number;
  page: number;
  pageSize: number;
};

export const listAllListings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { q?: string; categories?: unknown; page?: number; pageSize?: number }) => ({
    q: String(d?.q ?? "").trim().slice(0, 80),
    categories: parseCategorySlugs(d?.categories),
    page: Number.isFinite(Number(d?.page)) ? Math.max(1, Math.trunc(Number(d.page))) : 1,
    pageSize: Number.isFinite(Number(d?.pageSize)) ? Math.min(100, Math.max(10, Math.trunc(Number(d.pageSize)))) : 25,
  }))
  .handler(async ({ data, context }): Promise<AdminListingPage> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const needle = data.q.replace(/[%_,()]/g, "");
    const categoryValues = data.categories.length > 0
      ? [...new Set(data.categories.flatMap((slug) => {
          const category = getProductCategory(slug);
          return category ? [category.label, ...category.aliases] : [];
        }))]
      : [];
    let query = supabaseAdmin
      .from("listings")
      .select("id,title,seller_id,moderation_status,moderation_note,moderation_at,paused_until,status,cover_url,created_at,price_cents,currency,category", { count: "exact" })
      .order("created_at", { ascending: false });
    if (needle) query = query.or(`title.ilike.%${needle}%,category.ilike.%${needle}%`);
    if (categoryValues.length > 0) query = query.in("category", categoryValues);
    const from = (data.page - 1) * data.pageSize;
    const { data: rows, error, count } = await query.range(from, from + data.pageSize - 1);
    if (error) throw new Error(error.message);
    const sellerIds = [...new Set((rows ?? []).map((row) => row.seller_id))];
    const { data: profiles, error: profilesError } = sellerIds.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id,handle,display_name")
          .in("id", sellerIds)
      : { data: [] as { id: string; handle: string | null; display_name: string | null }[], error: null };
    if (profilesError) throw new Error(profilesError.message);
    const profilesById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    return {
      items: (rows ?? []).map((row) => {
        const profile = profilesById.get(row.seller_id);
        return {
          ...row,
          seller_handle: profile?.handle ?? null,
          seller_name: profile?.display_name ?? null,
        };
      }),
      total: count ?? 0,
      page: data.page,
      pageSize: data.pageSize,
    };
  });

export const bulkModerateListings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ids?: unknown }) => {
    const ids = [...new Set((Array.isArray(d?.ids) ? d.ids : []).map((value) => String(value)))]
      .filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
      .slice(0, 200);
    if (ids.length === 0) throw new Error("Bitte mindestens ein Produkt auswählen.");
    return { ids };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: listings, error: listingError } = await supabaseAdmin
      .from("listings")
      .select("id,kind")
      .in("id", data.ids);
    if (listingError) throw new Error("Produktstatus konnte nicht geprüft werden.");
    if (!listings?.length) throw new Error("Produkte nicht gefunden.");
    if (listings.some((listing) => listing.kind !== "digital" && listing.kind !== "service")) {
      throw new Error("Diese Angebote können nicht freigegeben werden.");
    }
    const { error } = await supabaseAdmin
      .from("listings")
      .update({
        moderation_status: "approved",
        status: "published",
        moderation_note: null,
        pause_reason: null,
        paused_until: null,
        moderation_at: new Date().toISOString(),
      })
      .in("id", listings.map((listing) => listing.id));
    if (error) throw new Error(error.message);
    return { ok: true, updated: listings.length };
  });

export const pauseListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; hours: number }) => {
    const hours = Math.round(Number(d?.hours));
    if (!Number.isInteger(hours) || hours < 1 || hours > 24 * 365) {
      throw new Error("Die Pause muss zwischen 1 Stunde und 365 Tagen liegen.");
    }
    return { id: String(d.id), hours };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: listing, error: listingError } = await supabaseAdmin
      .from("listings")
      .select("id,status,moderation_status")
      .eq("id", data.id)
      .maybeSingle();
    if (listingError) throw new Error("Produktstatus konnte nicht geprüft werden.");
    if (!listing) throw new Error("Produkt nicht gefunden.");
    if (listing.status !== "published" || listing.moderation_status !== "approved") {
      throw new Error("Nur veröffentlichte Produkte können pausiert werden.");
    }
    const pausedUntil = new Date(Date.now() + data.hours * 3_600_000).toISOString();
    const { error } = await supabaseAdmin
      .from("listings")
      .update({ pause_reason: "admin_paused", paused_until: pausedUntil })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true, paused_until: pausedUntil };
  });

export const warnListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; note?: string }) => ({
    id: String(d.id),
    note: d?.note ? String(d.note).slice(0, 500) : null,
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: listing, error: listingError } = await supabaseAdmin
      .from("listings")
      .select("id,seller_id,title")
      .eq("id", data.id)
      .maybeSingle();
    if (listingError) throw new Error(listingError.message);
    if (!listing) throw new Error("Produkt nicht gefunden.");
    if (!listing.seller_id) throw new Error("Verkäufer nicht gefunden.");
    const body = data.note
      ? `Warnung zu deinem Produkt "${listing.title ?? "Produkt"}": ${data.note}`
      : `Dein Produkt "${listing.title ?? "Produkt"}" hat eine Verwarnung von CreaHQ erhalten. Bitte prüfe den Inhalt.`;
    const { error } = await supabaseAdmin.from("notifications").insert({
      user_id: listing.seller_id,
      category: "system",
      title: "Verwarnung für dein Produkt",
      body: body.slice(0, 500),
      link: `/listing/${encodeURIComponent(listing.id)}`,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteListingAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => ({ id: String(d.id) }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: usage } = await supabaseAdmin
      .from("order_items")
      .select("id")
      .eq("listing_id", data.id)
      .limit(1);
    if (usage && usage.length > 0) {
      const { error } = await supabaseAdmin
        .from("listings")
        .update({ status: "archived", moderation_status: "rejected", moderation_note: "Vom Admin archiviert", pause_reason: null, paused_until: null, moderation_at: new Date().toISOString() })
        .eq("id", data.id);
      if (error) throw new Error(error.message);
      return { ok: true, archived: true };
    }
    const { error } = await supabaseAdmin.from("listings").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true, archived: false };
  });

export const setUserPro = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; pro: boolean }) => ({ userId: String(d.userId), pro: Boolean(d.pro) }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    if (data.userId === context.userId) throw new Error("Du kannst deinen eigenen Pro-Status nicht ändern.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ is_pro: data.pro, pro_expires_at: null })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Founding-Creator-Badge serverseitig vergeben/entziehen (max. 20 manuell markierte). */
export const setFoundingCreator = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; founding: boolean }) => ({
    userId: String(d.userId),
    founding: Boolean(d.founding),
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.founding) {
      const { count } = await supabaseAdmin
        .from("founding_creators")
        .select("user_id", { count: "exact", head: true });
      if ((count ?? 0) >= 20) throw new Error("Maximal 20 Founding Creator sind möglich.");
      const { error } = await supabaseAdmin.from("founding_creators").upsert(
        { user_id: data.userId, granted_by: context.userId },
        { onConflict: "user_id", ignoreDuplicates: true },
      );
      if (error) throw new Error("Founding-Creator konnte nicht gespeichert werden. Ist die neueste Migration angewendet?");
    } else {
      const { error } = await supabaseAdmin.from("founding_creators").delete().eq("user_id", data.userId);
      if (error) throw new Error("Founding-Creator konnte nicht entfernt werden.");
    }
    return { ok: true };
  });

export const setUserVerified = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; verified: boolean }) => ({
    userId: String(d.userId),
    verified: Boolean(d.verified),
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    if (data.userId === context.userId) throw new Error("Du kannst dich nicht selbst verifizieren.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ is_verified: data.verified })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export type AdminRedeemCode = {
  id: string;
  code: string;
  code_type: "founder" | "pro" | "beta_tester" | "discount";
  max_uses: number | null;
  used_count: number;
  created_at: string;
  valid_until: string | null;
  duration_days: number | null;
  discount_percent: number | null;
};

export const listRedeemCodes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminRedeemCode[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: redeemCodes, error: redeemError }, { data: discounts, error: discountError }] = await Promise.all([
      supabaseAdmin
        .from("founder_redeem_codes")
        .select("id,code,code_type,max_uses,used_count,created_at,valid_until,duration_days")
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("discount_codes")
        .select("id,code,amount,max_uses,used_count,created_at,valid_until")
        .is("owner_id", null)
        .order("created_at", { ascending: false }),
    ]);
    if (redeemError) throw new Error(redeemError.message);
    if (discountError) throw new Error(discountError.message);
    const mappedRedeems = (redeemCodes ?? []).map((item) => ({
      ...item,
      code_type: item.code_type as AdminRedeemCode["code_type"],
      valid_until: item.valid_until,
      duration_days: item.duration_days,
      discount_percent: null,
    }));
    const mappedDiscounts = (discounts ?? []).map((item) => ({
      id: item.id,
      code: item.code,
      code_type: "discount" as const,
      max_uses: item.max_uses,
      used_count: item.used_count,
      created_at: item.created_at,
      valid_until: item.valid_until,
      duration_days: null,
      discount_percent: item.amount,
    }));
    return [...mappedRedeems, ...mappedDiscounts].sort((a, b) => b.created_at.localeCompare(a.created_at));
  });

export const createRedeemCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    code?: string;
    codeType: string;
    maxUses?: number | null;
    validDays?: number | null;
    durationDays?: number | null;
    discountPercent?: number | null;
  }) => {
    const codeType = ["founder", "pro", "discount"].includes(d.codeType)
      ? (d.codeType as AdminRedeemCode["code_type"])
      : null;
    const code = String(d.code ?? "").trim().toUpperCase();
    const maxUses = d.maxUses == null ? null : Number(d.maxUses);
    const validDays = d.validDays == null ? null : Number(d.validDays);
    const durationDays = d.durationDays == null ? null : Number(d.durationDays);
    const discountPercent = d.discountPercent == null ? null : Number(d.discountPercent);
    if (!codeType) throw new Error("Ungültiger Code-Typ.");
    if (code && !/^[A-Z0-9-]{3,40}$/.test(code)) throw new Error("Der Code darf nur Buchstaben, Zahlen und Bindestriche enthalten.");
    if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000000)) {
      throw new Error("Die maximale Einlösungszahl muss mindestens 1 sein.");
    }
    if (validDays !== null && (!Number.isInteger(validDays) || validDays < 1 || validDays > 3650)) {
      throw new Error("Die Code-Gültigkeit muss zwischen 1 und 3650 Tagen liegen.");
    }
    if (durationDays !== null && (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650)) {
      throw new Error("Die Pro-Laufzeit muss zwischen 1 und 3650 Tagen liegen.");
    }
    if (codeType === "pro" && durationDays === null) throw new Error("Bitte gib die Pro-Laufzeit in Tagen an.");
    if (codeType === "discount" && (discountPercent === null || !Number.isInteger(discountPercent) || discountPercent < 1 || discountPercent > 90)) {
      throw new Error("Der Rabatt muss zwischen 1 und 90 Prozent liegen.");
    }
    return { code, codeType, maxUses, validDays, durationDays, discountPercent };
  })
  .handler(async ({ data, context }) => {
    const callerRoles = await assertAdmin(context as Ctx);
    if (data.codeType === "founder" && !callerRoles.includes("founder")) {
      throw new Error("Nur Founder dürfen Founder-Einlösecodes erstellen.");
    }
    if (data.codeType === "discount" && !callerRoles.includes("founder")) {
      throw new Error("Nur Founder dürfen plattformweite Rabattcodes erstellen.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const code = data.code || `CREAHQ-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
    const validUntil = data.validDays === null ? null : new Date(Date.now() + data.validDays * 24 * 60 * 60 * 1000).toISOString();
    if (data.codeType === "discount") {
      const { data: created, error } = await supabaseAdmin
        .from("discount_codes")
        .insert({
          code,
          owner_id: null,
          scope: "global",
          kind: "percent",
          amount: data.discountPercent ?? 0,
          max_uses: data.maxUses,
          valid_until: validUntil,
        })
        .select("id,code,amount,max_uses,used_count,created_at,valid_until")
        .single();
      if (error) throw new Error(error.message);
      return {
        id: created.id,
        code: created.code,
        code_type: "discount",
        max_uses: created.max_uses,
        used_count: created.used_count,
        created_at: created.created_at,
        valid_until: created.valid_until,
        duration_days: null,
        discount_percent: created.amount,
      } satisfies AdminRedeemCode;
    }
    const grantsRole = data.codeType === "founder" ? "founder" : "buyer";
    const { data: created, error } = await supabaseAdmin
      .from("founder_redeem_codes")
      .insert({
        code,
        code_type: data.codeType,
        grants_role: grantsRole,
        max_uses: data.maxUses,
        valid_until: validUntil,
        duration_days: data.durationDays,
        created_by: (context as Ctx).userId,
      } as never)
      .select("id,code,code_type,max_uses,used_count,created_at,valid_until,duration_days")
      .single();
    if (error) throw new Error(error.message);
    return { ...created, code_type: created.code_type as AdminRedeemCode["code_type"], discount_percent: null } as AdminRedeemCode;
  });

export const deleteRedeemCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; codeType: AdminRedeemCode["code_type"] }) => ({
    id: String(d.id),
    codeType: d.codeType,
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const table = data.codeType === "discount" ? "discount_codes" : "founder_redeem_codes";
    const { error } = await supabaseAdmin.from(table).delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export type AdminBroadcast = {
  id: string;
  title: string;
  body: string;
  audience: string;
  recipient_count: number;
  created_at: string;
};

export type BroadcastAudience = "all" | "seller" | "pro" | "verified" | "custom";
const BROADCAST_AUDIENCES = ["all", "seller", "pro", "verified"] as const;
const BROADCAST_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isActiveProfile(profile: { banned: boolean | null; suspended_until: string | null }) {
  if (profile.banned) return false;
  if (profile.suspended_until && new Date(profile.suspended_until) > new Date()) return false;
  return true;
}

async function resolveAudienceRecipients(
  supabaseAdmin: SupabaseClient<Database>,
  audiences: string[],
  userIds: string[],
): Promise<string[]> {
  const recipients = new Set<string>();

  const addProfiles = async (mode: "all" | "pro" | "verified") => {
    let query = supabaseAdmin
      .from("profiles")
      .select("id,is_pro,pro_expires_at,is_verified,banned,suspended_until");
    if (mode === "pro") query = query.eq("is_pro", true);
    if (mode === "verified") query = query.eq("is_verified", true);
    const { data: profiles, error } = await query.limit(5000);
    if (error) throw new Error("Zielgruppe konnte nicht ermittelt werden.");
    for (const profile of profiles ?? []) {
      if (!isActiveProfile(profile)) continue;
      if (mode === "pro" && !isProActive(profile.is_pro, profile.pro_expires_at)) continue;
      recipients.add(profile.id);
    }
  };

  if (audiences.includes("all")) await addProfiles("all");
  if (audiences.includes("pro")) await addProfiles("pro");
  if (audiences.includes("verified")) await addProfiles("verified");

  if (audiences.includes("seller")) {
    const { data: sellerRoles, error } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("role", "seller");
    if (error) throw new Error("Verkäufer konnten nicht ermittelt werden.");
    const sellerIds = [...new Set((sellerRoles ?? []).map((row) => row.user_id))];
    for (let i = 0; i < sellerIds.length; i += 500) {
      const { data: profiles, error: profileError } = await supabaseAdmin
        .from("profiles")
        .select("id,banned,suspended_until")
        .in("id", sellerIds.slice(i, i + 500));
      if (profileError) throw new Error("Zielgruppe konnte nicht ermittelt werden.");
      for (const profile of profiles ?? []) {
        if (isActiveProfile(profile)) recipients.add(profile.id);
      }
    }
  }

  for (let i = 0; i < userIds.length; i += 500) {
    const { data: profiles, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("id,banned,suspended_until")
      .in("id", userIds.slice(i, i + 500));
    if (profileError) throw new Error("Ausgewählte Nutzer konnten nicht ermittelt werden.");
    for (const profile of profiles ?? []) {
      if (isActiveProfile(profile)) recipients.add(profile.id);
    }
  }

  return [...recipients];
}

export const sendAdminMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { userId: string; body: string }) => {
    const userId = String(input?.userId ?? "");
    const body = String(input?.body ?? "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
      throw new Error("Ungültiger Nutzer.");
    }
    if (!body || body.length > 4000) throw new Error("Die Nachricht muss zwischen 1 und 4.000 Zeichen enthalten.");
    return { userId, body };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const adminId = (context as Ctx).userId;
    if (data.userId === adminId) throw new Error("Du kannst dir selbst keine Nachricht schreiben.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: existing, error: existingError } = await supabaseAdmin
      .from("conversations")
      .select("id")
      .is("listing_id", null)
      .eq("buyer_id", data.userId)
      .eq("seller_id", adminId)
      .is("buyer_deleted_at", null)
      .is("seller_deleted_at", null)
      .maybeSingle();
    if (existingError) throw new Error("Der Chat konnte nicht geladen werden.");

    let conversationId = existing?.id;
    if (!conversationId) {
      const { data: created, error: createError } = await supabaseAdmin
        .from("conversations")
        .insert({ listing_id: null, buyer_id: data.userId, seller_id: adminId })
        .select("id")
        .single();
      if (createError && createError.code !== "23505") throw new Error("Der Chat konnte nicht erstellt werden.");
      if (created) conversationId = created.id;
      else {
        const { data: raced, error: raceError } = await supabaseAdmin
          .from("conversations")
          .select("id")
          .is("listing_id", null)
          .eq("buyer_id", data.userId)
          .eq("seller_id", adminId)
          .is("buyer_deleted_at", null)
          .is("seller_deleted_at", null)
          .maybeSingle();
        if (raceError || !raced) throw new Error("Der Chat konnte nicht geladen werden.");
        conversationId = raced.id;
      }
    }

    const { error: messageError } = await supabaseAdmin.from("messages").insert({
      conversation_id: conversationId,
      sender_id: adminId,
      body: data.body,
    });
    if (messageError) throw new Error("Die Nachricht konnte nicht gesendet werden.");
    const { error: touchError } = await supabaseAdmin
      .from("conversations")
      .update({ last_message_at: new Date().toISOString() })
      .eq("id", conversationId);
    if (touchError) throw new Error("Nachricht gesendet, aber der Chat konnte nicht aktualisiert werden.");
    const { error: notificationError } = await supabaseAdmin.from("notifications").insert({
      user_id: data.userId,
      category: "message",
      title: "Nachricht von CreaHQ",
      body: data.body.slice(0, 140),
      link: `/nachrichten?c=${encodeURIComponent(conversationId!)}`,
    });
    if (notificationError) console.warn("Admin message notification could not be created.", notificationError);
    return { conversationId };
  });

export const sendAdminBroadcast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { audience?: string; audiences?: unknown; userIds?: unknown; title: string; body: string }) => {
    const rawAudiences = Array.isArray(input?.audiences)
      ? input.audiences
      : input?.audience
        ? [input.audience]
        : [];
    const audiences = [...new Set(
      rawAudiences
        .map((value) => String(value))
        .filter((value) => (BROADCAST_AUDIENCES as readonly string[]).includes(value)),
    )];
    const rawUserIds = Array.isArray(input?.userIds) ? input.userIds.map((value) => String(value)) : [];
    const userIds = [...new Set(rawUserIds.filter((value) => BROADCAST_UUID_RE.test(value)))].slice(0, 500);
    if (audiences.length === 0 && userIds.length === 0) {
      throw new Error("Bitte wähle mindestens eine Zielgruppe oder bestimmte Nutzer aus.");
    }
    const title = String(input?.title ?? "").trim();
    const body = String(input?.body ?? "").trim();
    if (!title || title.length > 120) throw new Error("Der Betreff muss zwischen 1 und 120 Zeichen enthalten.");
    if (!body || body.length > 4000) throw new Error("Die Nachricht muss zwischen 1 und 4.000 Zeichen enthalten.");
    return { audiences, userIds, title, body };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const recipientIds = await resolveAudienceRecipients(supabaseAdmin, data.audiences, data.userIds);
    if (!recipientIds.length) throw new Error("In dieser Zielgruppe sitzt gerade niemand.");

    const now = new Date().toISOString();
    for (let i = 0; i < recipientIds.length; i += 500) {
      const { error: notificationError } = await supabaseAdmin.from("notifications").insert(
        recipientIds.slice(i, i + 500).map((userId) => ({
          user_id: userId,
          category: "founder_news",
          title: data.title,
          body: data.body.slice(0, 140),
          link: "/nachrichten",
        })),
      );
      if (notificationError) throw new Error("Die Massen-Nachricht konnte nicht zugestellt werden.");
    }

    const audienceLabel = [...data.audiences, ...(data.userIds.length ? ["custom"] : [])].join(",");
    const { error: logError } = await supabaseAdmin.from("admin_broadcasts").insert({
      title: data.title,
      body: data.body,
      audience: audienceLabel,
      recipient_count: recipientIds.length,
      sent_by: (context as Ctx).userId,
      created_at: now,
    });
    if (logError) console.warn("Broadcast log could not be saved.", logError.message);

    return { recipients: recipientIds.length };
  });

export const listAdminBroadcasts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminBroadcast[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("admin_broadcasts")
      .select("id,title,body,audience,recipient_count,created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error("Frühere Sendungen konnten nicht geladen werden.");
    return (data ?? []) as AdminBroadcast[];
  });


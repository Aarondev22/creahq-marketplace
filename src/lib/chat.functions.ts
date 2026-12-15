import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabase } from "@/integrations/supabase/client";

export type Conversation = {
  id: string;
  buyer_id: string;
  buyer_deleted_at: string | null;
  seller_id: string;
  seller_deleted_at: string | null;
  listing_id: string | null;
  last_message_at: string;
  other_id: string;
  other_name: string;
  other_handle: string | null;
  listing_title: string | null;
  listing_cover: string | null;
  listing_images: string[];
  listing_description: string | null;
  listing_category: string | null;
  listing_price_cents: number | null;
  listing_currency: string | null;
  listing_kind: "digital" | "service" | null;
  listing_location: string | null;
  listing_condition: string | null;
  listing_shipping_mode: string | null;
  listing_shipping_price_cents: number | null;
  listing_shipping_carrier: string | null;
  listing_processing_time: string | null;
  listing_stock: number | null;
  seller_handle: string | null;
  seller_name: string | null;
  seller_avatar: string | null;
  seller_bio: string | null;
  last_message_preview: string | null;
  has_unread: boolean;
};

export type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  kind?: string | null;
  offer_id?: string | null;
};

async function myId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  const id = data.user?.id;
  if (!id) throw new Error("Bitte melde dich an.");
  return id;
}

export async function fetchConversations(): Promise<Conversation[]> {
  const me = await myId();
  const { data: convs, error } = await supabase
    .from("conversations")
    .select("id,buyer_id,seller_id,listing_id,last_message_at,buyer_deleted_at,seller_deleted_at")
    .or(`buyer_id.eq.${me},seller_id.eq.${me}`)
    .order("last_message_at", { ascending: false });
  if (error) throw new Error(error.message);
  const rows = convs ?? [];
  if (rows.length === 0) return [];

  const otherIds = [...new Set(rows.map((c) => (c.buyer_id === me ? c.seller_id : c.buyer_id)))];
  const listingIds = [...new Set(rows.map((c) => c.listing_id).filter(Boolean))] as string[];

  const sellerIds = [...new Set(rows.map((c) => c.seller_id))];
  const [profilesResult, listingsResult, latestMessagesResult, unreadMessagesResult] = await Promise.all([
    supabase.from("profiles").select("id,display_name,handle,avatar_url,bio").in("id", [...new Set([...otherIds, ...sellerIds])]),
    listingIds.length
      ? supabase.from("listings").select("id,title,description,category,cover_url,images,kind,price_cents,currency,location,condition,shipping_mode,shipping_price_cents,shipping_carrier,processing_time,stock").in("id", listingIds)
      : Promise.resolve({
          data: [] as {
            id: string;
            title: string;
            description: string | null;
            category: string | null;
            cover_url: string | null;
            images: string[];
            kind: "digital" | "service";
            price_cents: number;
            currency: string;
            location: string | null;
            condition: string | null;
            shipping_mode: string;
            shipping_price_cents: number;
            shipping_carrier: string | null;
            processing_time: string | null;
            stock: number | null;
          }[],
          error: null,
        }),
    supabase.from("messages").select("conversation_id,body").in("conversation_id", rows.map((row) => row.id)).order("created_at", { ascending: false }).limit(1000),
    supabase.from("messages").select("conversation_id").in("conversation_id", rows.map((row) => row.id)).neq("sender_id", me).is("read_at", null).limit(1000),
  ]);

  if (profilesResult.error || listingsResult.error || latestMessagesResult.error || unreadMessagesResult.error) {
    throw new Error("Chatübersicht konnte nicht vollständig geladen werden.");
  }
  const pMap = new Map((profilesResult.data ?? []).map((p) => [p.id, p]));
  const lMap = new Map((listingsResult.data ?? []).map((l) => [l.id, l]));
  const latestMessageByConversation = new Map<string, string>();
  for (const message of latestMessagesResult.data ?? []) {
    if (!latestMessageByConversation.has(message.conversation_id)) {
      latestMessageByConversation.set(message.conversation_id, message.body);
    }
  }
  const unreadConversationIds = new Set((unreadMessagesResult.data ?? []).map((message) => message.conversation_id));

  return rows.map((c) => {
    const otherId = c.buyer_id === me ? c.seller_id : c.buyer_id;
    const p = pMap.get(otherId);
    const l = c.listing_id ? lMap.get(c.listing_id) : undefined;
    return {
      ...c,
      other_id: otherId,
      other_name: p?.display_name ?? "Nutzer:in",
      other_handle: p?.handle ?? null,
      listing_title: l?.title ?? null,
      listing_cover: l?.cover_url ?? null,
      listing_images: l?.images ?? [],
      listing_description: l?.description ?? null,
      listing_category: l?.category ?? null,
      listing_price_cents: l?.price_cents ?? null,
      listing_currency: l?.currency ?? null,
      listing_kind: l?.kind ?? null,
      listing_location: l?.location ?? null,
      listing_condition: l?.condition ?? null,
      listing_shipping_mode: l?.shipping_mode ?? null,
      listing_shipping_price_cents: l?.shipping_price_cents ?? null,
      listing_shipping_carrier: l?.shipping_carrier ?? null,
      listing_processing_time: l?.processing_time ?? null,
      listing_stock: l?.stock ?? null,
      seller_handle: pMap.get(c.seller_id)?.handle ?? null,
      seller_name: pMap.get(c.seller_id)?.display_name ?? null,
      seller_avatar: pMap.get(c.seller_id)?.avatar_url ?? null,
      seller_bio: pMap.get(c.seller_id)?.bio ?? null,
      last_message_preview: latestMessageByConversation.get(c.id) ?? null,
      has_unread: unreadConversationIds.has(c.id),
    } as Conversation;
  });
}

export async function markConversationRead(conversationId: string): Promise<void> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(conversationId)) {
    throw new Error("Ungültige Chat-ID.");
  }

  try {
    const { error } = await supabase.rpc("mark_conversation_read", {
      p_conversation_id: conversationId,
    });
    if (error) console.warn("markConversationRead skipped", error);
  } catch (error) {
    console.warn("markConversationRead skipped", error);
  }
}

export async function deleteConversationForMe(conversationId: string): Promise<void> {
  const { error } = await supabase.rpc("delete_conversation_for_self", {
    p_conversation_id: conversationId,
  });
  if (error) throw new Error("Der Chat konnte nicht in den Papierkorb verschoben werden.");
}

export async function restoreConversationForMe(conversationId: string): Promise<void> {
  const { error } = await supabase.rpc("restore_conversation_for_self", {
    p_conversation_id: conversationId,
  });
  if (error) throw new Error("Der Chat konnte nicht wiederhergestellt werden.");
}

export async function fetchMessages(conversationId: string): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from("messages")
    .select("id,conversation_id,sender_id,body,created_at,kind,offer_id")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []) as ChatMessage[];
}

/** Notify the other participant — must never break sending. */
async function notifyRecipient(conversationId: string, senderId: string) {
  try {
    const { data: conv } = await supabase
      .from("conversations")
      .select("buyer_id,seller_id")
      .eq("id", conversationId)
      .maybeSingle();
    if (!conv) return;
    const recipient = conv.buyer_id === senderId ? conv.seller_id : conv.buyer_id;
    await supabase.from("notifications").insert({
      user_id: recipient,
      category: "message",
      title: "Neue Nachricht",
      body: "Du hast eine neue Nachricht erhalten.",
      link: `/nachrichten?c=${encodeURIComponent(conversationId)}`,
    });
  } catch {
    /* Benachrichtigung ist optional */
  }
}

export async function sendMessage(conversationId: string, body: string): Promise<ChatMessage> {
  const me = await myId();
  if (body.trim().length < 1 || body.length > 4000) throw new Error("Nachricht ist leer oder zu lang.");
  // The database message_evidence trigger applies the authoritative per-user rate limit.
  const { data, error } = await supabase
    .from("messages")
    .insert({ conversation_id: conversationId, sender_id: me, body })
    .select("id,conversation_id,sender_id,body,created_at,kind,offer_id")
    .single();
  if (error) throw new Error(error.message);

  try {
    await supabase
      .from("conversations")
      .update({ last_message_at: new Date().toISOString() })
      .eq("id", conversationId);
  } catch {
    /* ignore */
  }
  await notifyRecipient(conversationId, me);
  return data as ChatMessage;
}

export async function blockUser(blockedUserId: string): Promise<void> {
  const me = await myId();
  if (me === blockedUserId) throw new Error("Du kannst dich nicht selbst blockieren.");
  type BlockTable = {
    insert: (
      value: { blocker_id: string; blocked_id: string },
    ) => Promise<{ error: { message: string; code: string } | null }>;
  };
  const blocks = supabase.from("user_blocks" as never) as unknown as BlockTable;
  const { error } = await blocks.insert(
    { blocker_id: me, blocked_id: blockedUserId },
  );
  if (error && error.code !== "23505") throw new Error(error.message);
}

/** Chat always uses the listing's actual seller and the authenticated buyer. */
export const startConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { listingId: string }) => {
    const listingId = String(d?.listingId ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(listingId)) {
      throw new Error("Ungültiges Produkt.");
    }
    return { listingId };
  })
  .handler(async ({ data, context }): Promise<string> => {
    const { data: active, error: activeError } = await context.supabase.rpc("is_account_active");
    if (activeError || !active) throw new Error("Dein Konto ist derzeit pausiert oder gesperrt.");

    const { data: listing, error: listingError } = await context.supabase
      .from("listings")
      .select("id,seller_id,status,moderation_status")
      .eq("id", data.listingId)
      .maybeSingle();
    if (listingError) throw new Error("Das Produkt konnte für den Chat nicht überprüft werden.");
    if (!listing || listing.status !== "published" || listing.moderation_status !== "approved") {
      throw new Error("Dieses Produkt ist derzeit nicht für einen Chat verfügbar.");
    }
    if (listing.seller_id === context.userId) throw new Error("Das ist dein eigenes Produkt.");

    const { data: allowed, error: blockError } = await context.supabase.rpc("chat_allowed", {
      _a: context.userId,
      _b: listing.seller_id,
    });
    if (blockError) throw new Error("Der Chat konnte nicht überprüft werden.");
    if (!allowed) throw new Error("Zwischen euch ist ein Chat blockiert.");

    const { data: existing, error: existingError } = await context.supabase
      .from("conversations")
      .select("id")
      .eq("listing_id", listing.id)
      .eq("buyer_id", context.userId)
      .eq("seller_id", listing.seller_id)
      .is("buyer_deleted_at", null)
      .is("seller_deleted_at", null)
      .maybeSingle();
    if (existingError) throw new Error("Der bestehende Chat konnte nicht geladen werden.");
    if (existing?.id) return existing.id;

    const { data: created, error: createError } = await context.supabase
      .from("conversations")
      .insert({ listing_id: listing.id, buyer_id: context.userId, seller_id: listing.seller_id })
      .select("id")
      .single();
    if (createError) throw new Error("Der Chat konnte nicht erstellt werden. Bitte lade die Seite neu und versuche es erneut.");
    return created.id;
  });

async function findOrCreateDirectConversation(
  context: { supabase: typeof supabase; userId: string },
  otherUserId: string,
): Promise<string> {
  if (otherUserId === context.userId) throw new Error("Du kannst keinen Chat mit dir selbst starten.");
  const { data: active, error: activeError } = await context.supabase.rpc("is_account_active");
  if (activeError || !active) throw new Error("Dein Konto ist derzeit pausiert oder gesperrt.");
  const { data: allowed, error: blockError } = await context.supabase.rpc("chat_allowed", {
    _a: context.userId,
    _b: otherUserId,
  });
  if (blockError) throw new Error("Der Chat konnte nicht überprüft werden.");
  if (!allowed) throw new Error("Zwischen euch ist ein Chat blockiert.");

  const { data: existing, error: existingError } = await context.supabase
    .from("conversations")
    .select("id")
    .is("listing_id", null)
    .eq("buyer_id", context.userId)
    .eq("seller_id", otherUserId)
    .is("buyer_deleted_at", null)
    .is("seller_deleted_at", null)
    .maybeSingle();
  if (existingError) throw new Error("Der bestehende Chat konnte nicht geladen werden.");
  if (existing?.id) return existing.id;

  const { data: created, error: createError } = await context.supabase
    .from("conversations")
    .insert({ listing_id: null, buyer_id: context.userId, seller_id: otherUserId })
    .select("id")
    .single();
  if (!createError) return created.id;
  if (createError.code === "23505") {
    const { data: racedConversation, error: raceError } = await context.supabase
      .from("conversations")
      .select("id")
      .is("listing_id", null)
      .eq("buyer_id", context.userId)
      .eq("seller_id", otherUserId)
      .is("buyer_deleted_at", null)
      .is("seller_deleted_at", null)
      .maybeSingle();
    if (!raceError && racedConversation?.id) return racedConversation.id;
  }
  throw new Error("Der Chat konnte nicht erstellt werden. Bitte versuche es erneut.");
}

export const startShopConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { sellerId: string }) => {
    const sellerId = String(input?.sellerId ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sellerId)) {
      throw new Error("Ungültiger Shop.");
    }
    return { sellerId };
  })
  .handler(async ({ data, context }) => {
    const { data: profile, error } = await context.supabase
      .from("profiles")
      .select("id")
      .eq("id", data.sellerId)
      .maybeSingle();
    if (error || !profile) throw new Error("Dieser Shop konnte nicht gefunden werden.");
    return findOrCreateDirectConversation(context, data.sellerId);
  });

export const startSupportConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<string | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: roleRows, error: rolesError } = await supabaseAdmin
      .from("user_roles")
      .select("user_id,role")
      .in("role", ["founder", "admin"])
      .limit(100);
    if (rolesError) {
      console.warn("Support roles could not be loaded.", rolesError);
      return null;
    }
    const supportIds = [...new Set((roleRows ?? []).map((row) => row.user_id))]
      .filter((userId) => userId !== context.userId);
    // Kein anderer Support da (z. B. Founder schreibt sich selbst): Kontakt wird ohne Chat gespeichert.
    if (!supportIds.length) return null;

    const { data: supportProfiles, error: profilesError } = await supabaseAdmin
      .from("profiles")
      .select("id,banned,suspended_until")
      .in("id", supportIds);
    if (profilesError) {
      console.warn("Support profiles could not be loaded.", profilesError);
      return null;
    }
    const roleById = new Map((roleRows ?? []).map((row) => [row.user_id, row.role]));
    const support = (supportProfiles ?? [])
      .filter((profile) => !profile.banned && (!profile.suspended_until || new Date(profile.suspended_until) <= new Date()))
      .sort((a, b) => Number(roleById.get(b.id) === "founder") - Number(roleById.get(a.id) === "founder"))[0];
    if (!support) return null;
    return findOrCreateDirectConversation(context, support.id);
  });

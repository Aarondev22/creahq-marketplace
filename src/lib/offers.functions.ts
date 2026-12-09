import { supabase } from "@/integrations/supabase/client";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { validateOfferAction } from "@/lib/security-rules";

export type Offer = {
  id: string;
  conversation_id: string;
  listing_id: string;
  seller_id: string;
  buyer_id: string;
  created_by: string | null;
  price_cents: number;
  qty: number;
  note: string | null;
  expires_at: string;
  accepted_at: string | null;
  declined_at: string | null;
  withdrawn_at: string | null;
  created_at: string;
};

const COLS =
  "id,conversation_id,listing_id,seller_id,buyer_id,created_by,price_cents,qty,note,expires_at,accepted_at,declined_at,withdrawn_at,created_at";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const offers = () => supabase.from("private_offers") as any;

export async function fetchOffers(conversationId: string): Promise<Offer[]> {
  const { data, error } = await offers()
    .select(COLS)
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Offer[];
}

export async function createOffer(input: {
  conversationId: string;
  listingId: string;
  sellerId: string;
  buyerId: string;
  priceCents: number;
  qty: number;
  note?: string;
  days?: number;
}): Promise<Offer> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Nicht eingeloggt");
  const priceCents = Math.round(input.priceCents);
  if (!Number.isSafeInteger(priceCents) || priceCents < 100) {
    throw new Error("Der Mindestpreis für Angebote beträgt 1,00 €.");
  }

  const expires = new Date(Date.now() + (input.days ?? 7) * 86_400_000).toISOString();
  const { data, error } = await offers()
    .insert({
      conversation_id: input.conversationId,
      listing_id: input.listingId,
      seller_id: input.sellerId,
      buyer_id: input.buyerId,
      created_by: u.user.id,
      price_cents: priceCents,
      qty: Math.max(1, Math.round(input.qty)),
      note: input.note?.trim() || null,
      expires_at: expires,
    })
    .select(COLS)
    .single();
  if (error) throw new Error(error.message);

  // The record_offer_event database trigger writes the chat entry for this offer.
  return data as Offer;
}

export async function respondToOffer(offerId: string, accept: boolean): Promise<Offer> {
  return changeOfferState({ data: { offerId, action: accept ? "accept" : "decline" } });
}

export async function withdrawOffer(offerId: string): Promise<Offer> {
  return changeOfferState({ data: { offerId, action: "withdraw" } });
}

export const changeOfferState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { offerId: string; action: "accept" | "decline" | "withdraw" }) => ({
    offerId: String(data.offerId),
    action: validateOfferAction(data.action),
  }))
  .handler(async ({ data, context }): Promise<Offer> => {
    const { data: active, error: activeError } = await context.supabase.rpc("is_account_active");
    if (activeError || !active) throw new Error("Dein Konto ist derzeit pausiert oder gesperrt.");
    const { data: offer, error: offerError } = await context.supabase
      .from("private_offers")
      .select(COLS)
      .eq("id", data.offerId)
      .maybeSingle();
    if (offerError || !offer) throw new Error("Das Angebot konnte nicht gefunden werden.");

    const userId = context.userId;
    const isParticipant = userId === offer.seller_id || userId === offer.buyer_id;
    if (!isParticipant || !offer.created_by || ![offer.seller_id, offer.buyer_id].includes(offer.created_by)) {
      throw new Error("Du darfst dieses Angebot nicht bearbeiten.");
    }

    const { data: conversation, error: conversationError } = await context.supabase
      .from("conversations")
      .select("seller_id,buyer_id")
      .eq("id", offer.conversation_id)
      .maybeSingle();
    if (
      conversationError ||
      !conversation ||
      conversation.seller_id !== offer.seller_id ||
      conversation.buyer_id !== offer.buyer_id
    ) {
      throw new Error("Das Angebot gehört nicht zu dieser Unterhaltung.");
    }

    const now = new Date();
    const { data: allowed, error: blockError } = await context.supabase.rpc("chat_allowed", { _a: offer.buyer_id, _b: offer.seller_id });
    if (blockError || !allowed) throw new Error("Dieser Chat ist gesperrt.");
    if (
      offer.accepted_at ||
      offer.declined_at ||
      offer.withdrawn_at ||
      new Date(offer.expires_at) <= now
    ) {
      throw new Error("Dieses Angebot ist nicht mehr offen.");
    }
    if (data.action === "withdraw" ? offer.created_by !== userId : offer.created_by === userId) {
      throw new Error("Nur die andere Person kann antworten; nur der Absender kann zurückziehen.");
    }

    const timestamp = now.toISOString();
    const patch: {
      accepted_at?: string;
      declined_at?: string;
      withdrawn_at?: string;
    } =
      data.action === "accept"
        ? { accepted_at: timestamp }
        : data.action === "decline"
          ? { declined_at: timestamp }
          : { withdrawn_at: timestamp };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: updated, error: updateError } = await supabaseAdmin
      .from("private_offers")
      .update(patch)
      .eq("id", offer.id)
      .is("accepted_at", null)
      .is("declined_at", null)
      .is("withdrawn_at", null)
      .gt("expires_at", timestamp)
      .select(COLS)
      .maybeSingle();
    if (updateError || !updated) throw new Error("Das Angebot wurde gerade geändert. Bitte aktualisiere den Chat.");
    // The record_offer_event database trigger writes the status entry into the chat.
    return updated as Offer;
  });

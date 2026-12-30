import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buyerProtectionFeeCents } from "@/lib/fees";
import { validateAuctionCheckout } from "@/lib/auction-rules";
import { DOWNLOAD_CONSENT_TEXT, DOWNLOAD_CONSENT_VERSION, hasDownloadConsent } from "@/lib/checkout-rules";
import { trustedCheckoutOrigin } from "@/lib/security-rules";
import { generateUniqueLicenseKey } from "@/lib/license-keys";
import { isListingLive } from "@/lib/scheduled-publish-rules";

export type ListingBidRow = {
  id: string;
  amount_cents: number;
  created_at: string;
  bidder_name: string;
};

export type MyAuction = {
  id: string;
  title: string;
  cover_url: string | null;
  status: string;
  moderation_status: string;
  auction_start_cents: number | null;
  auction_min_increment_cents: number;
  auction_ends_at: string | null;
  auction_current_bid_cents: number | null;
  auction_current_bidder_id: string | null;
  auction_sold_at: string | null;
  created_at: string;
  bid_count: number;
};

export type MyBid = {
  listing_id: string;
  title: string;
  cover_url: string | null;
  my_amount_cents: number;
  created_at: string;
  status: string;
  moderation_status: string;
  auction_ends_at: string | null;
  auction_current_bid_cents: number | null;
  auction_current_bidder_id: string | null;
  auction_sold_at: string | null;
};

export type MyAuctionsResult = {
  selling: MyAuction[];
  bids: MyBid[];
};

function bidErrorMessage(error: { message?: string } | null | undefined): string {
  return error?.message?.trim() || "Das Gebot konnte nicht gespeichert werden. Bitte versuche es erneut.";
}

/** Öffentliche Gebotshistorie (nur Name/Kürzel, keine Nutzer-IDs). */
export const fetchListingBids = createServerFn({ method: "GET" })
  .inputValidator((d: { listingId?: unknown }) => ({ listingId: String(d?.listingId ?? "") }))
  .handler(async ({ data }): Promise<ListingBidRow[]> => {
    if (!data.listingId) return [];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const supabase = createClient<Database>(process.env["SUPABASE_URL"]!, key, {
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const headers = new Headers(init?.headers);
          if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
            headers.delete("Authorization");
          }
          headers.set("apikey", key);
          return fetch(input, { ...init, headers });
        },
      },
    });
    const { data: rows, error } = await supabase.rpc("public_listing_bids", {
      _listing_id: data.listingId,
    });
    if (error) {
      console.warn("Gebotshistorie konnte nicht geladen werden.", error);
      return [];
    }
    return (rows ?? []) as ListingBidRow[];
  });

/** Gebot abgeben – atomar über die Datenbankfunktion place_listing_bid. */
export const placeListingBid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { listingId?: unknown; amountCents?: unknown }) => ({
    listingId: String(d?.listingId ?? ""),
    amountCents: Math.round(Number(d?.amountCents)),
  }))
  .handler(async ({ data, context }): Promise<{
    currentBidCents: number;
    endsAt: string;
    minimumNextBidCents: number;
  }> => {
    if (!data.listingId) throw new Error("Auktion nicht gefunden.");
    if (!Number.isSafeInteger(data.amountCents) || data.amountCents <= 0) {
      throw new Error("Bitte gib ein gültiges Gebot an.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: bidListing, error: bidListingError } = await supabaseAdmin
      .from("listings")
      .select("publish_at")
      .eq("id", data.listingId)
      .maybeSingle();
    if (bidListingError) throw new Error("Die Auktion konnte nicht geprüft werden.");
    if (!bidListing) throw new Error("Auktion nicht gefunden.");
    if (!isListingLive(bidListing.publish_at ?? null, new Date())) {
      throw new Error("Diese Auktion startet erst später. Gebote sind vor dem Start nicht möglich.");
    }
    const { data: result, error } = await context.supabase.rpc("place_listing_bid", {
      _listing_id: data.listingId,
      _amount_cents: data.amountCents,
    });
    if (error) throw new Error(bidErrorMessage(error));
    const parsed = (result ?? null) as
      | { currentBidCents?: number; endsAt?: string; minimumNextBidCents?: number }
      | null;
    if (!parsed?.currentBidCents || !parsed.endsAt) {
      throw new Error("Das Gebot konnte nicht bestätigt werden.");
    }
    return {
      currentBidCents: parsed.currentBidCents,
      endsAt: parsed.endsAt,
      minimumNextBidCents: parsed.minimumNextBidCents ?? parsed.currentBidCents,
    };
  });

/** Eigene Auktionen (Verkäufer) und eigene Gebote (Käufer) für das Dashboard. */
export const fetchMyAuctions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MyAuctionsResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: sellingRows, error: sellingError }, { data: bidRows, error: bidsError }] = await Promise.all([
      supabaseAdmin
        .from("listings")
        .select(
          "id,title,cover_url,status,moderation_status,auction_start_cents,auction_min_increment_cents,auction_ends_at,auction_current_bid_cents,auction_current_bidder_id,auction_sold_at,created_at",
        )
        .eq("seller_id", context.userId)
        .eq("sale_type", "auction")
        .order("created_at", { ascending: false })
        .limit(50),
      supabaseAdmin
        .from("listing_bids")
        .select("listing_id,amount_cents,created_at")
        .eq("bidder_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    if (sellingError) throw new Error("Deine Auktionen konnten nicht geladen werden.");
    if (bidsError) throw new Error("Deine Gebote konnten nicht geladen werden.");

    const selling = (sellingRows ?? []) as unknown as Omit<MyAuction, "bid_count">[];
    const sellerIds = selling.map((row) => row.id);
    const bidCounts = new Map<string, number>();
    if (sellerIds.length) {
      const { data: countRows } = await supabaseAdmin
        .from("listing_bids")
        .select("listing_id")
        .in("listing_id", sellerIds);
      for (const row of countRows ?? []) {
        bidCounts.set(row.listing_id, (bidCounts.get(row.listing_id) ?? 0) + 1);
      }
    }

    const uniqueBidListingIds = [...new Set((bidRows ?? []).map((row) => row.listing_id))];
    let listingById = new Map<string, {
      title: string;
      cover_url: string | null;
      status: string;
      moderation_status: string;
      auction_ends_at: string | null;
      auction_current_bid_cents: number | null;
      auction_current_bidder_id: string | null;
      auction_sold_at: string | null;
    }>();
    if (uniqueBidListingIds.length) {
      const { data: listings } = await supabaseAdmin
        .from("listings")
        .select(
          "id,title,cover_url,status,moderation_status,auction_ends_at,auction_current_bid_cents,auction_current_bidder_id,auction_sold_at",
        )
        .in("id", uniqueBidListingIds);
      listingById = new Map((listings ?? []).map((row) => [row.id, row]));
    }

    const bids: MyBid[] = [];
    const seenListings = new Set<string>();
    for (const bid of bidRows ?? []) {
      if (seenListings.has(bid.listing_id)) continue;
      const listing = listingById.get(bid.listing_id);
      if (!listing) continue;
      seenListings.add(bid.listing_id);
      bids.push({
        listing_id: bid.listing_id,
        title: listing.title,
        cover_url: listing.cover_url,
        my_amount_cents: bid.amount_cents,
        created_at: bid.created_at,
        status: listing.status,
        moderation_status: listing.moderation_status,
        auction_ends_at: listing.auction_ends_at,
        auction_current_bid_cents: listing.auction_current_bid_cents,
        auction_current_bidder_id: listing.auction_current_bidder_id,
        auction_sold_at: listing.auction_sold_at,
      });
    }

    return {
      selling: selling.map((row) => ({ ...row, bid_count: bidCounts.get(row.id) ?? 0 })),
      bids,
    };
  });

/** Gewinner einer beendeten Auktion bezahlt das Höchstgebot über Stripe. */
export const createAuctionCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { listingId?: unknown; waiverAccepted?: unknown }) => ({
    listingId: String(d?.listingId ?? ""),
    waiverAccepted: d?.waiverAccepted === true,
  }))
  .handler(async ({ data, context }): Promise<{ url: string }> => {
    if (!hasDownloadConsent(data.waiverAccepted)) throw new Error(DOWNLOAD_CONSENT_TEXT);
    const secret = process.env["STRIPE_SECRET_KEY"];
    if (!secret) throw new Error("Zahlungen sind wegen Wartungsarbeiten vorübergehend nicht verfügbar.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile, error: profileError } = await context.supabase
      .from("profiles")
      .select("banned,suspended_until")
      .eq("id", context.userId)
      .maybeSingle();
    if (profileError) throw new Error("Dein Kontostatus konnte nicht geprüft werden.");
    if (
      !profile ||
      profile.banned ||
      (profile.suspended_until && new Date(profile.suspended_until) > new Date())
    ) {
      throw new Error("Dein Konto ist derzeit pausiert oder gesperrt.");
    }

    const { data: listing, error: listingError } = await supabaseAdmin
      .from("listings")
      .select(
        "id,title,price_cents,sale_type,auction_ends_at,auction_current_bid_cents,auction_current_bidder_id,auction_sold_at,status,moderation_status,kind,currency,cover_url,seller_id,generates_license_key,pause_reason,paused_until,publish_at",
      )
      .eq("id", data.listingId)
      .maybeSingle();
    if (listingError) throw new Error("Die Auktion konnte nicht geladen werden.");
    if (
      !listing ||
      listing.status !== "published" ||
      listing.moderation_status !== "approved" ||
      listing.kind !== "digital" ||
      (listing.pause_reason === "admin_paused" && listing.paused_until && new Date(listing.paused_until) > new Date())
    ) {
      throw new Error("Diese Auktion ist nicht mehr verfügbar.");
    }
    if (!isListingLive(listing.publish_at ?? null, new Date())) {
      throw new Error("Diese Auktion startet erst später. Ein Kauf ist vor dem Start nicht möglich.");
    }
    const checkoutError = validateAuctionCheckout({
      saleType: listing.sale_type,
      endsAt: listing.auction_ends_at,
      currentBidCents: listing.auction_current_bid_cents,
      currentBidderId: listing.auction_current_bidder_id,
      soldAt: listing.auction_sold_at,
      userId: context.userId,
    });
    if (checkoutError) throw new Error(checkoutError);

    const bidCents = Math.max(0, Math.round(listing.auction_current_bid_cents ?? 0));
    if (bidCents < 100) throw new Error("Der Gebotsbetrag ist ungültig.");

    const { default: Stripe } = await import("stripe");
    const stripe = new Stripe(secret);

    const { data: activeOrder, error: activeOrderError } = await supabaseAdmin
      .from("orders")
      .select("id,status,buyer_id,stripe_session_id")
      .eq("auction_listing_id", listing.id)
      .in("status", ["pending", "paid", "fulfilled"])
      .maybeSingle();
    if (activeOrderError) throw new Error("Der Auktionsstatus konnte nicht geprüft werden.");
    if (activeOrder?.status === "paid" || activeOrder?.status === "fulfilled") {
      throw new Error("Diese Auktion wurde bereits bezahlt.");
    }
    if (activeOrder?.status === "pending" && activeOrder.buyer_id !== context.userId) {
      throw new Error("Für diese Auktion läuft bereits ein Bezahlvorgang. Bitte warte einen Moment.");
    }
    if (activeOrder?.status === "pending") {
      if (activeOrder.stripe_session_id) {
        let oldSession: import("stripe").Stripe.Checkout.Session;
        try {
          oldSession = await stripe.checkout.sessions.retrieve(activeOrder.stripe_session_id);
        } catch {
          throw new Error("Dein laufender Bezahlvorgang konnte nicht geprüft werden. Bitte versuche es gleich noch einmal.");
        }
        if (oldSession.status === "open" && oldSession.url) return { url: oldSession.url };
        if (oldSession.status !== "expired") {
          throw new Error("Dein Bezahlvorgang wird bereits bearbeitet. Bitte warte einen Moment.");
        }
      }
      await supabaseAdmin.from("orders").update({ status: "cancelled" }).eq("id", activeOrder.id).eq("status", "pending");
    }

    let origin: string;
    try {
      origin = trustedCheckoutOrigin(getRequest().url);
    } catch {
      throw new Error("Der Bezahlvorgang konnte nicht sicher gestartet werden.");
    }

    const currency = (listing.currency || "eur").toLowerCase();
    const protectionCents = buyerProtectionFeeCents(bidCents);
    const totalCents = bidCents + protectionCents;
    const requestHeaders = getRequest().headers;
    const forwardedIp = requestHeaders.get("cf-connecting-ip")
      || requestHeaders.get("x-real-ip")
      || requestHeaders.get("x-forwarded-for")?.split(",")[0]
      || null;
    const buyerIp = forwardedIp ? forwardedIp.trim().slice(0, 64) || null : null;

    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .insert({
        buyer_id: context.userId,
        buyer_ip: buyerIp,
        auction_listing_id: listing.id,
        total_cents: totalCents,
        shipping_cents: 0,
        currency,
        status: "pending",
        discount_cents: 0,
        download_consent_at: new Date().toISOString(),
        download_consent_version: DOWNLOAD_CONSENT_VERSION,
      })
      .select("id")
      .single();
    if (orderError?.code === "23505") {
      throw new Error("Für diese Auktion läuft bereits ein Bezahlvorgang. Bitte schließe ihn ab oder warte einen Moment.");
    }
    if (orderError || !order) throw new Error("Die Bestellung konnte nicht angelegt werden.");

    const orderId = order.id;
    let licenseKey: string | null = null;
    if (listing.generates_license_key) {
      licenseKey = await generateUniqueLicenseKey(async (candidate) => {
        const { data: existingKey, error: keyError } = await supabaseAdmin
          .from("order_items")
          .select("id")
          .eq("license_key", candidate)
          .maybeSingle();
        if (keyError) throw new Error("Lizenzschlüssel konnte nicht geprüft werden.");
        return Boolean(existingKey);
      });
    }

    const { error: itemError } = await supabaseAdmin.from("order_items").insert({
      order_id: orderId,
      listing_id: listing.id,
      seller_id: listing.seller_id,
      unit_price_cents: bidCents,
      shipping_cents: 0,
      qty: 1,
      title_snapshot: listing.title,
      tip_cents: 0,
      creator_tip_cents: 0,
      platform_tip_cents: 0,
      license_type: "standard",
      license_key: licenseKey,
    });
    if (itemError) {
      await supabaseAdmin.from("orders").update({ status: "cancelled" }).eq("id", orderId);
      throw new Error("Die Bestellung konnte nicht vorbereitet werden.");
    }

    let stripeSessionId: string | null = null;
    try {
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        client_reference_id: orderId,
        metadata: { order_id: orderId },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency,
              unit_amount: bidCents,
              product_data: {
                name: `${listing.title} · Auktionsgewinn`,
                ...(listing.cover_url ? { images: [listing.cover_url] } : {}),
              },
            },
          },
          ...(protectionCents > 0
            ? [{
                quantity: 1,
                price_data: {
                  currency,
                  unit_amount: protectionCents,
                  product_data: { name: "CreaHQ Käuferschutz" },
                },
              }]
            : []),
        ],
        success_url: `${origin}/checkout/erfolg?order=${orderId}`,
        cancel_url: `${origin}/listing/${encodeURIComponent(listing.id)}?auktion=abbruch`,
      });
      stripeSessionId = session.id;
      const { error: sessionUpdateError } = await supabaseAdmin
        .from("orders")
        .update({ stripe_session_id: session.id })
        .eq("id", orderId);
      if (sessionUpdateError) throw sessionUpdateError;
      if (!session.url) throw new Error("Stripe hat keine Checkout-URL zurückgegeben.");
      return { url: session.url };
    } catch (error) {
      console.error("[auction] checkout failed", error);
      if (stripeSessionId) {
        try {
          await stripe.checkout.sessions.expire(stripeSessionId);
        } catch (expireError) {
          console.error("[auction] unable to expire checkout session", expireError);
        }
      }
      await supabaseAdmin.from("orders").update({ status: "cancelled" }).eq("id", orderId).eq("status", "pending");
      throw new Error("Der Bezahlvorgang konnte nicht gestartet werden. Bitte versuche es später erneut.");
    }
  });

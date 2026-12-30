import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { trustedCheckoutOrigin } from "@/lib/security-rules";
import {
  BOOST_DURATION_DAYS,
  BOOST_LABEL,
  canBoostListing,
  isBoostActive,
  resolveBoostPriceCents,
} from "@/lib/boost-rules";
import { isListingPreviewOnly } from "@/lib/scheduled-publish-rules";

/**
 * Einmaliger 7-Tage-Boost über Stripe Checkout (Preis-Startwert 4,90 €,
 * per ENV BOOST_PRICE_CENTS in Cent konfigurierbar).
 * Die Aktivierung erfolgt erst serverseitig im Stripe-Webhook.
 */
export const createListingBoostCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { listingId?: unknown }) => ({ listingId: String(d?.listingId ?? "") }))
  .handler(async ({ data, context }): Promise<{ url: string }> => {
    if (!data.listingId) throw new Error("Produkt nicht gefunden.");
    const secret = process.env["STRIPE_SECRET_KEY"];
    if (!secret) throw new Error("Zahlungen sind wegen Wartungsarbeiten vorübergehend nicht verfügbar.");

    const { data: listing, error } = await context.supabase
      .from("listings")
      .select("id,title,status,moderation_status,kind,cover_url,boosted_at,boosted_until,publish_at,pause_reason,paused_until")
      .eq("id", data.listingId)
      .eq("seller_id", context.userId)
      .maybeSingle();
    if (error) throw new Error("Produkt konnte nicht geprüft werden.");
    if (!listing) throw new Error("Produkt nicht gefunden.");

    const now = new Date();
    const access = canBoostListing({
      listingStatus: listing.status,
      moderationStatus: listing.moderation_status,
      isSellerOwner: true,
      isPublished: listing.status === "published" && listing.moderation_status === "approved",
    });
    if (!access.ok) throw new Error(access.reason ?? "Boost ist für dieses Produkt nicht möglich.");
    if (listing.kind !== "digital") throw new Error("Nur digitale Produkte können geboostet werden.");
    if (listing.pause_reason === "admin_paused" && listing.paused_until && Date.parse(listing.paused_until) > now.getTime()) {
      throw new Error("Pausierte Produkte können nicht geboostet werden.");
    }
    if (isListingPreviewOnly(listing.publish_at ?? null, now)) {
      throw new Error("Geplante Produkte können erst nach dem Start geboostet werden.");
    }
    if (isBoostActive({ startsAt: listing.boosted_at ?? null, endsAt: listing.boosted_until ?? null, now })) {
      throw new Error("Dieses Produkt ist bereits geboostet.");
    }

    let origin: string;
    try {
      origin = trustedCheckoutOrigin(getRequest().url);
    } catch {
      throw new Error("Der Bezahlvorgang konnte nicht sicher gestartet werden.");
    }

    const priceCents = resolveBoostPriceCents(process.env["BOOST_PRICE_CENTS"]);
    const { default: Stripe } = await import("stripe");
    const stripe = new Stripe(secret);
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      client_reference_id: listing.id,
      metadata: {
        boost_listing_id: listing.id,
        boost_seller_id: context.userId,
        boost_price_cents: String(priceCents),
      },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "eur",
            unit_amount: priceCents,
            product_data: {
              name: `Boost · ${BOOST_DURATION_DAYS} Tage Anzeige`,
              description: `Bewirbt „${listing.title}“ in Kategorie- und Suchergebnissen als „${BOOST_LABEL}“.`,
              ...(listing.cover_url ? { images: [listing.cover_url] } : {}),
            },
          },
        },
      ],
      success_url: `${origin}/dashboard?tab=listings&boost=success`,
      cancel_url: `${origin}/dashboard?tab=listings&boost=cancelled`,
    });
    if (!session.url) throw new Error("Stripe hat keine Checkout-URL zurückgegeben.");
    return { url: session.url };
  });

/** Aktueller Boost-Preis aus ENV (Cent), damit die UI denselben Preis zeigt. */
export const fetchBoostPrice = createServerFn({ method: "GET" }).handler(async (): Promise<{ priceCents: number }> => ({
  priceCents: resolveBoostPriceCents(process.env["BOOST_PRICE_CENTS"]),
}));

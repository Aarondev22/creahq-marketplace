import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buyerProtectionFeeCents } from "@/lib/fees";
import { validateBuyerPriceCents, validateMonthlyPriceCents } from "@/lib/launch-rules";
import { licenseTypeLabel, normalizeLicenseType, priceForLicense } from "@/lib/license-pricing";
import { trustedCheckoutOrigin } from "@/lib/security-rules";

export type BuyerListingSubscription = {
  id: string;
  listing_id: string;
  listing_title: string;
  unit_price_cents: number;
  buyer_protection_cents: number;
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
};

export const createListingSubscriptionCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { listingId: string; unitPriceCents?: number; licenseType?: string }) => ({
    listingId: String(input?.listingId ?? ""),
    unitPriceCents: input?.unitPriceCents === undefined ? undefined : Number(input.unitPriceCents),
    licenseType: normalizeLicenseType(input?.licenseType),
  }))
  .handler(async ({ data, context }): Promise<{ url: string }> => {
    // Monatliche Produkt-Abos sind eingestellt. Bestehende Abos bleiben kündbar.
    void data;
    void context;
    throw new Error("Monatliche Produkt-Abos werden nicht mehr angeboten. Auktionen sind der neue Verkaufsweg.");
    /* legacy flow below remains unreachable and is kept only for reference
    const secret = process.env.STRIPE_SECRET_KEY;
    if (!secret) throw new Error("Zahlungen sind wegen Wartungsarbeiten vorübergehend nicht verfügbar.");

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

    const { data: listing, error: listingError } = await context.supabase
      .from("listings")
      .select("id,title,price_cents,price_model,billing_interval,currency,cover_url,seller_id,status,moderation_status,kind,has_commercial_license,commercial_price_cents")
      .eq("id", data.listingId)
      .maybeSingle();
    if (listingError) throw new Error("Das Produkt konnte nicht geladen werden.");
    if (!listing || listing.status !== "published" || listing.moderation_status !== "approved") {
      throw new Error("Dieses Produkt ist derzeit nicht verfügbar.");
    }
    if (listing.billing_interval !== "monthly" || listing.kind !== "digital") {
      throw new Error("Dieses Produkt bietet kein Monatsabo an.");
    }
    if (listing.seller_id === context.userId) {
      throw new Error("Du kannst dein eigenes Produkt nicht abonnieren.");
    }

    const basePriceCents = listing.price_model === "pwyw"
      ? data.unitPriceCents
      : listing.price_cents;
    if (listing.price_model === "pwyw" && data.unitPriceCents === undefined) {
      throw new Error("Bitte gib deinen monatlichen Wunschpreis an.");
    }
    if (listing.price_model !== "pwyw" && data.unitPriceCents !== undefined) {
      throw new Error("Für dieses Produkt ist kein Wunschpreis vorgesehen.");
    }
    if (typeof basePriceCents !== "number") {
      throw new Error("Der Preis für das Abo ist ungültig.");
    }
    const buyerPriceError = validateBuyerPriceCents(listing.price_cents, basePriceCents);
    if (buyerPriceError) throw new Error(buyerPriceError);
    const unitPriceCents = priceForLicense({
      basePriceCents,
      licenseType: data.licenseType,
      hasCommercialLicense: listing.has_commercial_license,
      commercialPriceCents: listing.commercial_price_cents,
    });
    if (unitPriceCents === null) throw new Error("Für dieses Produkt wird keine gewerbliche Lizenz angeboten.");
    const monthlyPriceError = validateMonthlyPriceCents(unitPriceCents);
    if (monthlyPriceError) throw new Error(monthlyPriceError);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existingSubscription, error: existingError } = await context.supabase
      .from("listing_subscriptions")
      .select("id,status")
      .eq("buyer_id", context.userId)
      .eq("listing_id", listing.id)
      .in("status", ["pending", "trialing", "active", "past_due", "unpaid", "paused"])
      .maybeSingle();
    if (existingError) throw new Error("Dein bestehendes Abo konnte nicht geprüft werden.");
    if (existingSubscription) throw new Error("Für dieses Produkt besteht bereits ein Abo oder ein offener Checkout.");

    const currency = (listing.currency || "eur").toLowerCase();
    const protectionCents = buyerProtectionFeeCents(unitPriceCents);
    const { data: subscription, error: insertError } = await supabaseAdmin
      .from("listing_subscriptions")
      .insert({
        buyer_id: context.userId,
        seller_id: listing.seller_id,
        listing_id: listing.id,
        unit_price_cents: unitPriceCents,
        buyer_protection_cents: protectionCents,
        currency,
        license_type: data.licenseType,
        status: "pending",
      })
      .select("id")
      .single();
    if (insertError || !subscription) {
      if (insertError?.code === "23505") throw new Error("Für dieses Produkt besteht bereits ein Abo oder ein offener Checkout.");
      throw new Error("Dein Abo konnte nicht vorbereitet werden.");
    }

    let origin: string;
    try {
      origin = trustedCheckoutOrigin(getRequest().url);
    } catch {
      await supabaseAdmin.from("listing_subscriptions").delete().eq("id", subscription.id);
      throw new Error("Der Bezahlvorgang konnte nicht sicher gestartet werden.");
    }

    const { default: Stripe } = await import("stripe");
    const stripe = new Stripe(secret);
    try {
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        client_reference_id: subscription.id,
        metadata: {
          listing_subscription_id: subscription.id,
          buyer_id: context.userId,
        },
        subscription_data: {
          metadata: {
            listing_subscription_id: subscription.id,
          },
        },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency,
              unit_amount: unitPriceCents,
              recurring: { interval: "month" },
              product_data: {
                name: data.licenseType === "commercial"
                  ? `${listing.title} · ${licenseTypeLabel("commercial")}`
                  : listing.title,
                ...(listing.cover_url ? { images: [listing.cover_url] } : {}),
              },
            },
          },
          ...(protectionCents > 0
            ? [{
                quantity: 1 as const,
                price_data: {
                  currency,
                  unit_amount: protectionCents,
                  recurring: { interval: "month" as const },
                  product_data: { name: "CreaHQ Käuferschutz" },
                },
              }]
            : []),
        ],
        success_url: `${origin}/dashboard?tab=overview&abo=success`,
        cancel_url: `${origin}/listing/${encodeURIComponent(listing.id)}?abo=cancelled`,
      });
      if (!session.url) throw new Error("Stripe hat keine Checkout-URL zurückgegeben.");

      const { error: updateError } = await supabaseAdmin
        .from("listing_subscriptions")
        .update({ stripe_checkout_session_id: session.id })
        .eq("id", subscription.id);
      if (updateError) {
        await stripe.checkout.sessions.expire(session.id);
        throw updateError;
      }
      return { url: session.url };
    } catch (error) {
      await supabaseAdmin.from("listing_subscriptions").delete().eq("id", subscription.id);
      console.error("[stripe] subscription checkout failed", error);
      throw new Error("Der Abo-Bezahlvorgang konnte nicht gestartet werden. Bitte versuche es später erneut.");
    }
    */
  });

export const fetchMyListingSubscriptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<BuyerListingSubscription[]> => {
    try {
      const { data, error } = await context.supabase
        .from("listing_subscriptions")
        .select("id,listing_id,unit_price_cents,buyer_protection_cents,status,current_period_end,cancel_at_period_end,listings(title)")
        .eq("buyer_id", context.userId)
        .order("created_at", { ascending: false });
      if (error) {
        console.warn("listing_subscriptions query failed; returning an empty subscription list.", error);
        return [];
      }
      return (data ?? []).map((subscription) => {
        const listing = subscription.listings as unknown as { title: string } | null;
        return {
          id: subscription.id,
          listing_id: subscription.listing_id,
          listing_title: listing?.title ?? "Produkt",
          unit_price_cents: subscription.unit_price_cents,
          buyer_protection_cents: subscription.buyer_protection_cents,
          status: subscription.status,
          current_period_end: subscription.current_period_end,
          cancel_at_period_end: subscription.cancel_at_period_end,
        };
      });
    } catch (error) {
      console.warn("listing_subscriptions query failed; returning an empty subscription list.", error);
      return [];
    }
  });

export const cancelListingSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { subscriptionId: string }) => ({
    subscriptionId: String(input?.subscriptionId ?? ""),
  }))
  .handler(async ({ data, context }) => {
    const { data: subscription, error } = await context.supabase
      .from("listing_subscriptions")
      .select("id,stripe_subscription_id,status,cancel_at_period_end")
      .eq("id", data.subscriptionId)
      .eq("buyer_id", context.userId)
      .maybeSingle();
    if (error) throw new Error("Dein Abo konnte nicht geladen werden.");
    if (!subscription?.stripe_subscription_id) throw new Error("Für dieses Abo wurde noch keine Zahlung bestätigt.");
    if (subscription.status === "canceled" || subscription.status === "incomplete_expired") {
      throw new Error("Dieses Abo ist bereits beendet.");
    }
    if (subscription.cancel_at_period_end) return { ok: true };

    const secret = process.env.STRIPE_SECRET_KEY;
    if (!secret) throw new Error("Die Abo-Verwaltung ist wegen Wartungsarbeiten vorübergehend nicht verfügbar.");
    const { default: Stripe } = await import("stripe");
    const stripe = new Stripe(secret);
    const updated = await stripe.subscriptions.update(subscription.stripe_subscription_id, {
      cancel_at_period_end: true,
    });
    const periodEnd = updated.items.data[0]?.current_period_end;
    if (typeof periodEnd !== "number") throw new Error("Das Abo-Enddatum konnte nicht von Stripe geladen werden.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: updateError } = await supabaseAdmin
      .from("listing_subscriptions")
      .update({
        cancel_at_period_end: true,
        current_period_end: new Date(periodEnd * 1000).toISOString(),
        status: updated.status,
      })
      .eq("id", subscription.id);
    if (updateError) throw new Error("Stripe hat die Kündigung vorgemerkt, aber der Status konnte nicht aktualisiert werden.");
    return { ok: true };
  });

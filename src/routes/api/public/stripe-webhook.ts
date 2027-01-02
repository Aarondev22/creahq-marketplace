import { createFileRoute } from "@tanstack/react-router";
import { addonStepsFromStripe, storageAddonEntitlement } from "@/lib/storage-addon-rules";
import { isProActive } from "@/lib/shopTheme";
import { pauseListingsOverStorageQuota } from "@/lib/storage-limit-pause.server";
import { storageAddonPaymentFailedPatch } from "@/lib/storage-addon-rules";
import { BOOST_DURATION_DAYS, boostEndsAt, resolveBoostPriceCents } from "@/lib/boost-rules";

export const Route = createFileRoute("/api/public/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const signature = request.headers.get("stripe-signature") || "";
        const body = await request.text();

        const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
        const secret = process.env.STRIPE_SECRET_KEY || "";

        if (!webhookSecret || !secret) {
          return new Response("Stripe configuration missing", { status: 500 });
        }

        const { default: Stripe } = await import("stripe");
        const stripe = new Stripe(secret);

        let event: import("stripe").Stripe.Event;
        try {
          event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
        } catch (err) {
          console.error("[stripe-webhook] signature verification failed", err);
          return new Response("Invalid signature", { status: 401 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        async function syncListingSubscription(subscription: import("stripe").Stripe.Subscription) {
          const subscriptionId = subscription.metadata.listing_subscription_id;
          if (!subscriptionId) return null;
          const periodEnd = subscription.items.data[0]?.current_period_end;
          if (typeof periodEnd !== "number") throw new Error("Stripe-Subscription enthält kein Abrechnungsende.");
          const { data: row, error } = await supabaseAdmin
            .from("listing_subscriptions")
            .update({
              stripe_subscription_id: subscription.id,
              stripe_customer_id: typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id,
              status: subscription.status,
              current_period_end: new Date(periodEnd * 1000).toISOString(),
              cancel_at_period_end: subscription.cancel_at_period_end,
            })
            .eq("id", subscriptionId)
            .select("id")
            .maybeSingle();
          if (error) throw error;
          if (!row) throw new Error("Lokales Abo für Stripe-Subscription nicht gefunden.");
          return row.id;
        }

        async function finalizeSubscriptionSession(session: import("stripe").Stripe.Checkout.Session) {
          const localSubscriptionId = session.metadata?.listing_subscription_id;
          const stripeSubscriptionId = typeof session.subscription === "string"
            ? session.subscription
            : session.subscription?.id;
          if (
            session.mode !== "subscription" ||
            !localSubscriptionId ||
            session.client_reference_id !== localSubscriptionId ||
            !stripeSubscriptionId
          ) {
            console.error("[stripe-webhook] subscription checkout did not match expected metadata", session.id);
            return;
          }
          const subscription = await stripe.subscriptions.retrieve(stripeSubscriptionId);
          await syncListingSubscription(subscription);
        }

        function invoiceSubscriptionId(invoice: import("stripe").Stripe.Invoice) {
          const parent = invoice.parent;
          if (parent?.type !== "subscription_details" || !parent.subscription_details) return null;
          const subscription = parent.subscription_details.subscription;
          return typeof subscription === "string" ? subscription : subscription.id;
        }

        async function finalizeSubscriptionInvoice(invoice: import("stripe").Stripe.Invoice) {
          const stripeSubscriptionId = invoiceSubscriptionId(invoice);
          if (!stripeSubscriptionId) return;
          const subscription = await stripe.subscriptions.retrieve(stripeSubscriptionId);
          const localSubscriptionId = await syncListingSubscription(subscription);
          if (!localSubscriptionId) return;

          const { data: orderId, error } = await supabaseAdmin.rpc("record_listing_subscription_invoice", {
            _subscription_id: localSubscriptionId,
            _stripe_invoice_id: invoice.id,
            _stripe_subscription_id: stripeSubscriptionId,
            _amount_paid: invoice.amount_paid,
            _currency: invoice.currency,
          });
          if (error) throw error;
          if (!orderId) {
            console.error("[stripe-webhook] paid subscription invoice did not match its saved price", {
              invoiceId: invoice.id,
              subscriptionId: stripeSubscriptionId,
            });
            throw new Error("Subscription invoice did not match the saved subscription price.");
          }
        }

        async function markSubscriptionCheckoutExpired(session: import("stripe").Stripe.Checkout.Session) {
          const localSubscriptionId = session.metadata?.listing_subscription_id;
          if (!localSubscriptionId) return;
          const { error } = await supabaseAdmin
            .from("listing_subscriptions")
            .update({ status: "incomplete_expired" })
            .eq("id", localSubscriptionId)
            .in("status", ["pending", "incomplete"]);
          if (error) throw error;
        }

        async function syncStorageAddon(subscription: import("stripe").Stripe.Subscription) {
          const userId = subscription.metadata?.storage_addon_user_id;
          if (!userId) return false;
          const firstItem = subscription.items.data[0];
          const requestedSteps = addonStepsFromStripe({
            metadata: subscription.metadata,
            quantity: firstItem?.quantity ?? 0,
          });
          const unitAmount = firstItem?.price?.unit_amount ?? null;
          const entitlement = storageAddonEntitlement({
            status: subscription.status,
            requestedSteps,
            pricePerStepCents: unitAmount === null ? undefined : unitAmount,
            currency: firstItem?.price?.currency ?? null,
          });
          const { data: profile, error: profileError } = await supabaseAdmin
            .from("profiles")
            .select("is_pro,pro_expires_at")
            .eq("id", userId)
            .maybeSingle();
          if (profileError) throw profileError;
          const { error: updateError } = await supabaseAdmin
            .from("profiles")
            .update({
              extra_storage_steps: entitlement.entitledSteps,
              storage_addon_stripe_customer_id:
                typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id,
              storage_addon_stripe_subscription_id: subscription.id,
              storage_addon_status: subscription.status,
            } as never)
            .eq("id", userId);
          if (updateError) throw updateError;
          if (entitlement.shouldPauseOverQuota) {
            const proActive = isProActive(Boolean(profile?.is_pro), profile?.pro_expires_at ?? null);
            await pauseListingsOverStorageQuota(userId, proActive, entitlement.entitledSteps);
          }
          return true;
        }

        async function markAddonPaymentFailed(subscription: import("stripe").Stripe.Subscription) {
          const userId = subscription.metadata?.storage_addon_user_id;
          if (!userId) return false;
          const { data: profile, error: profileError } = await supabaseAdmin
            .from("profiles")
            .select("is_pro,pro_expires_at")
            .eq("id", userId)
            .maybeSingle();
          if (profileError) throw profileError;
          const { error: updateError } = await supabaseAdmin
            .from("profiles")
            .update(storageAddonPaymentFailedPatch() as never)
            .eq("id", userId);
          if (updateError) throw updateError;
          const proActive = isProActive(Boolean(profile?.is_pro), profile?.pro_expires_at ?? null);
          await pauseListingsOverStorageQuota(userId, proActive, 0);
          return true;
        }

        async function finalizeStorageAddonSession(session: import("stripe").Stripe.Checkout.Session) {
          const userId = session.metadata?.storage_addon_user_id;
          const stripeSubscriptionId = typeof session.subscription === "string"
            ? session.subscription
            : session.subscription?.id;
          if (!userId || session.mode !== "subscription" || !stripeSubscriptionId) return;
          if (session.payment_status === "unpaid" && session.status !== "complete") return;
          const subscription = await stripe.subscriptions.retrieve(stripeSubscriptionId);
          await syncStorageAddon(subscription);
        }

        async function markAddonCheckoutExpired(session: import("stripe").Stripe.Checkout.Session) {
          const userId = session.metadata?.storage_addon_user_id;
          if (!userId) return;
          const { error } = await supabaseAdmin
            .from("profiles")
            .update({ storage_addon_status: "incomplete_expired" } as never)
            .eq("id", userId);
          if (error) throw error;
        }

        async function finalizeBoostSession(session: import("stripe").Stripe.Checkout.Session) {
          const listingId = session.metadata?.boost_listing_id;
          const sellerId = session.metadata?.boost_seller_id;
          if (!listingId || !sellerId || session.mode !== "payment") return;
          if (session.client_reference_id !== listingId) return;
          if (session.payment_status !== "paid") return;
          const metadataCents = Number(session.metadata?.boost_price_cents);
          const expectedCents =
            Number.isFinite(metadataCents) && metadataCents >= 100
              ? Math.round(metadataCents)
              : resolveBoostPriceCents(process.env["BOOST_PRICE_CENTS"]);
          if ((session.amount_total ?? 0) < expectedCents) {
            console.error("[stripe-webhook] boost amount mismatch", { sessionId: session.id, amount: session.amount_total });
            return;
          }
          const { data: listing, error } = await supabaseAdmin
            .from("listings")
            .select("id,seller_id,status,moderation_status,kind,boost_stripe_session_id")
            .eq("id", listingId)
            .maybeSingle();
          if (error) throw error;
          if (
            !listing ||
            listing.seller_id !== sellerId ||
            listing.status !== "published" ||
            listing.moderation_status !== "approved" ||
            listing.kind !== "digital" &&
            listing.kind !== "service"
          ) {
            console.error("[stripe-webhook] boost target no longer eligible", { listingId, sessionId: session.id });
            return;
          }
          // Idempotenz: derselbe Checkout verlängert den Boost nicht doppelt.
          if (listing.boost_stripe_session_id === session.id) return;
          const now = new Date();
          const endsAt = boostEndsAt(now, BOOST_DURATION_DAYS);
          const { error: updateError } = await supabaseAdmin
            .from("listings")
            .update({
              boosted_at: now.toISOString(),
              boosted_until: endsAt.toISOString(),
              boost_stripe_session_id: session.id,
            } as never)
            .eq("id", listingId);
          if (updateError) throw updateError;
        }

        async function finalizeSession(session: import("stripe").Stripe.Checkout.Session) {
          const orderId = session.metadata?.order_id;
          if (!orderId || session.client_reference_id !== orderId || session.mode !== "payment") {
            console.error("[stripe-webhook] completed session did not match expected checkout metadata", session.id);
            return;
          }
          if (session.payment_status !== "paid") return;

          const shippingDetails = session.collected_information?.shipping_details;
          const shippingAddress = shippingDetails?.address
            ? {
                name: shippingDetails.name,
                line1: shippingDetails.address.line1 ?? null,
                line2: shippingDetails.address.line2 ?? null,
                city: shippingDetails.address.city ?? null,
                state: shippingDetails.address.state ?? null,
                postal_code: shippingDetails.address.postal_code ?? null,
                country: shippingDetails.address.country ?? null,
              }
            : null;

          const { data: finalized, error } = await supabaseAdmin.rpc("finalize_checkout_order", {
            _order_id: orderId,
            _stripe_session_id: session.id,
            _amount_total: session.amount_total ?? -1,
            _currency: session.currency ?? "",
            _shipping_address: shippingAddress,
            _buyer_country: session.customer_details?.address?.country ?? undefined,
          });
          if (error) throw error;
          if (!finalized) {
            console.error("[stripe-webhook] payment did not match a pending order", {
              orderId,
              sessionId: session.id,
              amount: session.amount_total,
              currency: session.currency,
            });
            return;
          }
          const { finalizeServiceOrdersForPaidOrder } = await import("@/lib/services.server");
          await finalizeServiceOrdersForPaidOrder(supabaseAdmin, orderId);

          try {
            const paymentIntentId =
              typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
            if (paymentIntentId) {
              const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] });
              const charge = paymentIntent.latest_charge;
              const fingerprint =
                charge && typeof charge === "object"
                  ? (charge as import("stripe").Stripe.Charge).payment_method_details?.card?.fingerprint ?? null
                  : null;
              if (fingerprint) {
                await supabaseAdmin
                  .from("orders")
                  .update({ buyer_card_fingerprint: fingerprint } as never)
                  .eq("id", orderId);
              }
            }
          } catch (fingerprintError) {
            console.warn("[stripe-webhook] card fingerprint could not be stored", fingerprintError);
          }
        }

        async function releaseSession(session: import("stripe").Stripe.Checkout.Session) {
          const orderId = session.metadata?.order_id;
          if (!orderId) {
            console.error("[stripe-webhook] expired or failed session is missing its order id", session.id);
            return;
          }
          const { error } = await supabaseAdmin.rpc("release_checkout_order", {
            _order_id: orderId,
            _stripe_session_id: session.id,
          });
          if (error) throw error;
        }

        switch (event.type) {
          case "checkout.session.completed":
            try {
              if (event.data.object.metadata?.boost_listing_id) {
                await finalizeBoostSession(event.data.object);
              } else if (event.data.object.metadata?.storage_addon_user_id) {
                await finalizeStorageAddonSession(event.data.object);
              } else if (event.data.object.mode === "subscription") {
                await finalizeSubscriptionSession(event.data.object);
              } else {
                await finalizeSession(event.data.object);
              }
            } catch (err) {
              console.error("[stripe-webhook] unable to finalize checkout", err);
              return new Response("Unable to finalize checkout", { status: 500 });
            }
            break;
          case "checkout.session.async_payment_succeeded":
            try {
              if (event.data.object.metadata?.boost_listing_id) {
                await finalizeBoostSession(event.data.object);
              } else if (event.data.object.metadata?.storage_addon_user_id) {
                await finalizeStorageAddonSession(event.data.object);
              } else if (event.data.object.mode === "subscription") {
                await finalizeSubscriptionSession(event.data.object);
              } else {
                await finalizeSession(event.data.object);
              }
            } catch (err) {
              console.error("[stripe-webhook] unable to finalize paid checkout", err);
              return new Response("Unable to finalize order", { status: 500 });
            }
            break;
          case "checkout.session.expired":
            if (event.data.object.metadata?.boost_listing_id) break;
            if (event.data.object.metadata?.storage_addon_user_id) {
              try {
                await markAddonCheckoutExpired(event.data.object);
              } catch (err) {
                console.error("[stripe-webhook] unable to expire storage addon checkout", err);
                return new Response("Unable to expire storage addon checkout", { status: 500 });
              }
              break;
            }
            if (event.data.object.mode === "subscription") {
              try {
                await markSubscriptionCheckoutExpired(event.data.object);
              } catch (err) {
                console.error("[stripe-webhook] unable to expire subscription checkout", err);
                return new Response("Unable to expire subscription checkout", { status: 500 });
              }
              break;
            }
            try {
              await releaseSession(event.data.object);
            } catch (err) {
              console.error("[stripe-webhook] unable to release failed checkout", err);
              return new Response("Unable to release order", { status: 500 });
            }
            break;
          case "checkout.session.async_payment_failed":
            if (event.data.object.metadata?.boost_listing_id) break;
            if (event.data.object.metadata?.storage_addon_user_id) {
              try {
                await markAddonCheckoutExpired(event.data.object);
              } catch (err) {
                console.error("[stripe-webhook] unable to fail storage addon checkout", err);
                return new Response("Unable to fail storage addon checkout", { status: 500 });
              }
              break;
            }
            if (event.data.object.mode === "subscription") {
              try {
                await markSubscriptionCheckoutExpired(event.data.object);
              } catch (err) {
                console.error("[stripe-webhook] unable to fail subscription checkout", err);
                return new Response("Unable to fail subscription checkout", { status: 500 });
              }
              break;
            }
            try {
              await releaseSession(event.data.object);
            } catch (err) {
              console.error("[stripe-webhook] unable to release failed checkout", err);
              return new Response("Unable to release order", { status: 500 });
            }
            break;
          case "invoice.paid":
            try {
              const stripeSubscriptionId = invoiceSubscriptionId(event.data.object);
              const subscription = stripeSubscriptionId
                ? await stripe.subscriptions.retrieve(stripeSubscriptionId)
                : null;
              if (subscription?.metadata?.storage_addon_user_id) {
                await syncStorageAddon(subscription);
              } else {
                await finalizeSubscriptionInvoice(event.data.object);
              }
            } catch (err) {
              console.error("[stripe-webhook] unable to record subscription invoice", err);
              return new Response("Unable to record subscription invoice", { status: 500 });
            }
            break;
          case "invoice.payment_failed":
            try {
              const stripeSubscriptionId = invoiceSubscriptionId(event.data.object);
              if (stripeSubscriptionId) {
                const subscription = await stripe.subscriptions.retrieve(stripeSubscriptionId);
                if (subscription.metadata?.storage_addon_user_id) {
                  await markAddonPaymentFailed(subscription);
                } else if (subscription.metadata?.listing_subscription_id) {
                  await syncListingSubscription(subscription);
                }
              }
            } catch (err) {
              console.error("[stripe-webhook] unable to update past-due subscription", err);
              return new Response("Unable to update subscription status", { status: 500 });
            }
            break;
          case "customer.subscription.updated":
          case "customer.subscription.deleted":
            try {
              if (event.data.object.metadata?.storage_addon_user_id) {
                await syncStorageAddon(event.data.object);
              } else {
                await syncListingSubscription(event.data.object);
              }
            } catch (err) {
              console.error("[stripe-webhook] unable to update subscription status", err);
              return new Response("Unable to update subscription status", { status: 500 });
            }
            break;
          default:
            break;
        }

        return new Response(JSON.stringify({ received: true }), { status: 200 });
      },
    },
  },
  component: () => null,
});
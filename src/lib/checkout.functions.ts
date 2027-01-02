import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DOWNLOAD_CONSENT_TEXT, DOWNLOAD_CONSENT_VERSION, hasDownloadConsent, requiresPayment, sellerBlocksBuyer } from "@/lib/checkout-rules";
import { applyDiscountToLines, calculateCheckoutTotals } from "@/lib/checkout-pricing";
import { trustedCheckoutOrigin } from "@/lib/security-rules";
import { buyerProtectionFeeCents, calculateTipSplit, validateTipCents } from "@/lib/fees";
import { generateUniqueLicenseKey } from "@/lib/license-keys";
import { stockPurchaseError } from "@/lib/tax-rules";
import { isListingLive } from "@/lib/scheduled-publish-rules";
import { isProActive } from "@/lib/shopTheme";
import { finalizeServiceOrdersForPaidOrder } from "@/lib/services.server";
import { resolveServicePackageForCheckout } from "@/lib/service-rules";
import {
  licenseTypeLabel,
  normalizeLicenseType,
  priceForLicense,
  type LicenseType,
} from "@/lib/license-pricing";

export type CheckoutLine = {
  listing_id: string;
  qty: number;
  package_id?: string;
  offer_id?: string;
  unit_price_cents?: number;
  tip_cents?: number;
  license_type?: LicenseType;
  order_bump_source_listing_id?: string;
};

export type CheckoutResult = { url: string } | { error: string };

export const createCheckoutSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { items: CheckoutLine[]; waiverAccepted?: boolean; discountCode?: string; useShopCredit?: boolean }) => ({
      waiverAccepted: d?.waiverAccepted === true,
      useShopCredit: d?.useShopCredit === true,
      discountCode: String(d?.discountCode ?? "")
        .trim()
        .toUpperCase()
        .slice(0, 40),
      items: (Array.isArray(d?.items) ? d.items : []).slice(0, 50).map((i) => ({
        listing_id: String(i.listing_id),
        qty: Math.min(Math.max(Number(i.qty) || 1, 1), 99),
        package_id: i.package_id ? String(i.package_id) : undefined,
        offer_id: i.offer_id ? String(i.offer_id) : undefined,
        order_bump_source_listing_id: i.order_bump_source_listing_id
          ? String(i.order_bump_source_listing_id)
          : undefined,
        license_type: normalizeLicenseType(i.license_type),
        unit_price_cents: i.unit_price_cents === undefined ? undefined : Number(i.unit_price_cents),
        tip_cents: i.tip_cents === undefined
          ? 0
          : typeof i.tip_cents === "number"
            ? i.tip_cents
            : Number.NaN,
      })),
    }),
  )
  .handler(async ({ data, context }): Promise<CheckoutResult> => {
    const secret = process.env["STRIPE_SECRET_KEY"];
    if (data.items.length === 0) return { error: "Dein Warenkorb ist leer." };
    if (!hasDownloadConsent(data.waiverAccepted))
      return { error: DOWNLOAD_CONSENT_TEXT };

    const { supabase, userId } = context;
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("banned,suspended_until,is_pro,pro_expires_at")
      .eq("id", userId)
      .maybeSingle();
    if (profileError) return { error: "Dein Kontostatus konnte nicht geprüft werden." };
    if (
      !profile ||
      profile.banned ||
      (profile.suspended_until && new Date(profile.suspended_until) > new Date())
    ) {
      return { error: "Dein Konto ist derzeit pausiert oder gesperrt." };
    }

    let origin: string;
    try {
      origin = trustedCheckoutOrigin(getRequest().url);
    } catch {
      return { error: "Der Bezahlvorgang konnte nicht sicher gestartet werden." };
    }

    const { data: listings, error } = await supabase
      .from("listings")
      .select(
        "id,title,price_cents,price_model,billing_interval,sale_type,auction_ends_at,auction_current_bid_cents,auction_current_bidder_id,auction_sold_at,currency,cover_url,seller_id,status,moderation_status,kind,shipping_mode,shipping_price_cents,has_commercial_license,commercial_price_cents,generates_license_key,order_bump_listing_id,stock,publish_at",
      )
      .in(
        "id",
        data.items.map((i) => i.listing_id),
      );
    if (error) return { error: "Produkte konnten nicht geladen werden." };

    const checkoutNow = new Date();
    const available = (listings ?? []).filter(
      (listing) =>
        listing.status === "published" &&
        listing.moderation_status === "approved" &&
        isListingLive(listing.publish_at ?? null, checkoutNow),
    );
    const lines = data.items
      .map((item) => ({
        item,
        listing: available.find((listing) => listing.id === item.listing_id),
      }))
      .filter(
        (
          line,
        ): line is { item: typeof line.item; listing: NonNullable<(typeof available)[number]> } =>
          Boolean(line.listing),
      );

    if (lines.length !== data.items.length)
      return { error: "Mindestens ein Produkt ist nicht mehr verfügbar." };
    if (lines.some((line) => line.listing.kind !== "service")) {
      return { error: "CreaHQ bietet nur Service-Pakete an. Entferne frühere digitale Produkte aus dem Warenkorb." };
    }
    if (lines.some((line) => !line.item.package_id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(line.item.package_id))) {
      return { error: "Bitte wähle für jedes Service-Angebot ein Paket." };
    }
    const packageIds = [...new Set(lines.map((line) => line.item.package_id!))];
    const { data: packages, error: packagesError } = await supabase
      .from("listing_packages")
      .select("id,listing_id,name,price_cents,delivery_days,revisions,is_active")
      .in("id", packageIds);
    if (packagesError) return { error: "Die Service-Pakete konnten nicht geladen werden." };
    const packageNameByListing = new Map<string, string>();
    for (const line of lines) {
      const pkg = resolveServicePackageForCheckout(packages ?? [], line.listing.id, line.item.package_id);
      if (!pkg) return { error: `Das gewählte Paket für „${line.listing.title}“ ist nicht mehr verfügbar.` };
      line.listing = { ...line.listing, price_cents: pkg.price_cents };
      packageNameByListing.set(line.listing.id, pkg.name);
    }
    for (const line of lines) {
      const stockError = stockPurchaseError(
        (line.listing as { stock?: number | null }).stock,
        line.listing.title,
      );
      if (stockError) return { error: stockError };
    }
    for (const line of lines) {
      const tipError = validateTipCents(line.item.tip_cents ?? 0);
      if (tipError) return { error: `Trinkgeld für „${line.listing.title}“: ${tipError}` };
    }
    if (lines.some((line) => line.listing.billing_interval !== "one_time")) {
      return { error: "Monatliche Produkt-Abos werden nicht mehr angeboten." };
    }
    if (lines.some((line) => (line.listing as { sale_type?: string | null }).sale_type === "auction")) {
      return { error: "Auktionsprodukte werden direkt auf der Produktseite bezahlt." };
    }
    for (const line of lines) {
      if (line.item.offer_id && line.item.unit_price_cents !== undefined) {
        return { error: "Angebotspreise können nicht mit einem Wunschpreis kombiniert werden." };
      }
      if (line.listing.price_model === "pwyw") {
        const price = line.item.unit_price_cents;
        if (typeof price !== "number" || !Number.isSafeInteger(price) || price < line.listing.price_cents) {
          return { error: `Der Wunschpreis für „${line.listing.title}“ liegt unter dem Mindestpreis.` };
        }
        line.listing = { ...line.listing, price_cents: price };
      } else if (line.item.unit_price_cents !== undefined) {
        return { error: "Ein Wunschpreis wurde für ein Produkt mit Festpreis übermittelt." };
      }
    }
    if (lines.some((line) => line.listing.seller_id === userId)) {
      return { error: "Du kannst deine eigenen Produkte nicht kaufen." };
    }
    if (new Set(lines.map((line) => (line.listing.currency || "eur").toLowerCase())).size !== 1) {
      return {
        error: "Produkte mit unterschiedlichen Währungen können nicht gemeinsam bezahlt werden.",
      };
    }

    if (new Set(lines.map(line => line.listing.id)).size !== lines.length || lines.some(line => !Number.isInteger(line.item.qty) || line.item.qty !== 1)) {
      return { error: "Service-Pakete können nur einmal pro Bestellung gekauft werden." };
    }
    for (const line of lines) {
      const sourceId = line.item.order_bump_source_listing_id;
      if (!sourceId) continue;
      const source = lines.find((candidate) => candidate.listing.id === sourceId);
      if (!source || source.listing.order_bump_listing_id !== line.listing.id) {
        return { error: `Die Zusatz-Empfehlung „${line.listing.title}“ ist ohne das passende Ausgangsprodukt nicht gültig.` };
      }
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sellerIds = [...new Set(lines.map(line => line.listing.seller_id))];
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const [sellerPlansResult, monthSalesResult] = await Promise.all([
      supabaseAdmin.from("profiles").select("id,is_pro,pro_expires_at").in("id", sellerIds),
      supabaseAdmin
        .from("order_items")
        .select("seller_id,qty,orders!inner(status)")
        .in("seller_id", sellerIds)
        .gte("created_at", monthStart.toISOString())
        .in("orders.status", ["paid", "fulfilled"]),
    ]);
    const sellerProThisMonth = new Map<string, boolean>();
    for (const plan of sellerPlansResult.data ?? []) {
      sellerProThisMonth.set(plan.id, isProActive(!!plan.is_pro, plan.pro_expires_at));
    }
    const sellerSalesThisMonth = new Map<string, number>();
    for (const row of (monthSalesResult.data ?? []) as { seller_id: string; qty: number }[]) {
      sellerSalesThisMonth.set(row.seller_id, (sellerSalesThisMonth.get(row.seller_id) ?? 0) + (row.qty ?? 0));
    }
    const { data: blocks, error: blocksError } = await supabaseAdmin.from("user_blocks").select("blocker_id,blocked_id").eq("blocked_id", userId).in("blocker_id", sellerIds);
    if (blocksError) return { error: "Die Kauferlaubnis konnte nicht geprüft werden." };
    if (sellerBlocksBuyer(blocks ?? [], sellerIds, userId)) return { error: "Ein oder mehrere Verkäufer in deinem Warenkorb akzeptieren keine Bestellungen von deinem Konto." };

    const offerIds = lines
      .map((line) => line.item.offer_id)
      .filter((id): id is string => Boolean(id));
    if (offerIds.length) {
      const { data: offers, error: offersError } = await supabase
        .from("private_offers")
        .select(
          "id,listing_id,seller_id,buyer_id,created_by,price_cents,qty,accepted_at,declined_at,withdrawn_at,expires_at",
        )
        .in("id", offerIds);
      if (offersError) return { error: "Das Angebot konnte nicht geprüft werden." };
      for (const line of lines) {
        if (!line.item.offer_id) continue;
        const offer = (offers ?? []).find((candidate) => candidate.id === line.item.offer_id);
        if (
          !offer ||
          offer.seller_id !== line.listing.seller_id ||
          offer.buyer_id !== userId ||
          offer.listing_id !== line.listing.id ||
          !offer.created_by ||
          offer.created_by === userId ||
          (line.listing.kind === "digital" && offer.qty !== 1) ||
          !offer.accepted_at ||
          offer.declined_at ||
          offer.withdrawn_at ||
          new Date(offer.expires_at) < new Date()
        ) {
          return { error: `Der Angebotspreis für „${line.listing.title}“ ist nicht mehr gültig.` };
        }
        line.listing = { ...line.listing, price_cents: offer.price_cents };
        line.item = { ...line.item, qty: offer.qty };
      }
    }

    for (const line of lines) {
      const licenseType = normalizeLicenseType(line.item.license_type);
      const unitPrice = priceForLicense({
        basePriceCents: line.listing.price_cents,
        licenseType,
        hasCommercialLicense: line.listing.has_commercial_license,
        commercialPriceCents: line.listing.commercial_price_cents,
      });
      if (unitPrice === null) {
        return { error: `Für „${line.listing.title}“ wird keine gewerbliche Lizenz angeboten.` };
      }
      line.item = { ...line.item, license_type: licenseType };
      if (unitPrice !== line.listing.price_cents) {
        line.listing = { ...line.listing, price_cents: unitPrice };
      }
    }

    const originalProductsTotalCents = lines.reduce(
      (sum, line) => sum + line.listing.price_cents * line.item.qty,
      0,
    );
    const shippingForLine = (line: (typeof lines)[number]) =>
      line.listing.kind !== "digital" && line.listing.shipping_mode === "extra"
        ? Math.max(0, line.listing.shipping_price_cents ?? 0) * line.item.qty
        : 0;
    const shippingCents = lines.reduce((sum, line) => sum + shippingForLine(line), 0);
    let discountCode: { id: string; amount: number } | null = null;
    let voucherCode = "";
    if (data.discountCode) {
      if (!/^[A-Z0-9-]{3,40}$/.test(data.discountCode)) return { error: "Der Code ist ungültig." };
      const now = new Date().toISOString();
      const { data: foundCode, error: discountError } = await supabaseAdmin.from("discount_codes")
        .select("id,amount,kind,owner_id,scope").eq("code", data.discountCode).eq("active", true)
        .lte("valid_from", now).or(`valid_until.is.null,valid_until.gt.${now}`).maybeSingle();
      if (discountError) return { error: "Der Code konnte nicht geprüft werden." };
      if (!foundCode) {
        // The transactional credit function validates existence, ownership and available balance.
        voucherCode = data.discountCode;
      } else {
        if ((foundCode.kind !== "percent" && foundCode.kind !== "fixed") || foundCode.amount < 1 ||
          (foundCode.kind === "percent" && foundCode.amount > 100) ||
          !["global", "shop"].includes(foundCode.scope) || (foundCode.scope === "shop" && !foundCode.owner_id)) return { error: "Der Rabattcode ist ungültig oder abgelaufen." };
        if (foundCode.scope === "shop" && !sellerIds.includes(foundCode.owner_id ?? "")) return { error: "Dieser Code gilt nur im ausstellenden Shop." };
        let eligibleSellers = sellerIds;
        if (foundCode.scope === "global") {
          const { data: participants, error: participantError } = await supabaseAdmin.from("profiles").select("id").in("id", sellerIds).eq("campaign_opt_in", true);
          if (participantError) return { error: "Die Aktion konnte nicht geprüft werden." };
          eligibleSellers = (participants ?? []).map(p => p.id);
          if (!eligibleSellers.length) return { error: "Die Shops im Warenkorb nehmen an dieser Aktion nicht teil." };
        }
        const discounted = applyDiscountToLines(
          lines.map((line) => ({
            seller_id: line.listing.seller_id,
            unit_price_cents: line.listing.price_cents,
            qty: line.item.qty,
          })),
          {
            kind: foundCode.kind,
            amount: foundCode.amount,
            ownerId: foundCode.owner_id,
            eligibleSellers,
          },
        );
        discountCode = { id: foundCode.id, amount: foundCode.amount };
        lines.forEach((line, index) => {
          line.listing = {
            ...line.listing,
            price_cents: discounted.lines[index]?.unit_price_cents ?? line.listing.price_cents,
          };
        });
      }
    }

    const productsTotalCents = lines.reduce(
      (sum, line) => sum + line.listing.price_cents * line.item.qty,
      0,
    );
    const buyerIsPro = isProActive(Boolean(profile.is_pro), profile.pro_expires_at);
    const checkoutLineItemCount =
      lines.filter((line) => line.listing.price_cents > 0).length +
      lines.filter((line) => (line.item.tip_cents ?? 0) > 0).length +
      (shippingCents > 0 ? 1 : 0) +
      (buyerProtectionFeeCents(productsTotalCents, buyerIsPro) > 0 ? 1 : 0);
    if (checkoutLineItemCount > 100) {
      return { error: "Der Checkout unterstützt höchstens 100 Zahlungspositionen. Entferne Produkte oder Trinkgelder." };
    }
    let totalCents = productsTotalCents + shippingCents;
    const discountCents = originalProductsTotalCents - productsTotalCents;
    const firstLine = lines[0];
    if (!firstLine) return { error: "Dein Warenkorb ist leer." };
    const currency = (firstLine.listing.currency || "eur").toLowerCase();

    const requestHeaders = getRequest().headers;
    const forwardedIp = requestHeaders.get("cf-connecting-ip")
      || requestHeaders.get("x-real-ip")
      || requestHeaders.get("x-forwarded-for")?.split(",")[0]
      || null;
    const buyerIp = forwardedIp ? forwardedIp.trim().slice(0, 64) || null : null;

    const { data: order, error: orderError } = await supabase
      .from("orders")
      .insert({
        buyer_id: userId,
        buyer_ip: buyerIp,
        total_cents: totalCents,
        shipping_cents: shippingCents,
        currency,
        status: "pending",
        discount_code_id: discountCode?.id ?? null,
        discount_cents: discountCents,
        download_consent_at: new Date().toISOString(),
        download_consent_version: DOWNLOAD_CONSENT_VERSION,
      })
      .select("id")
      .single();
    if (orderError || !order)
      return { error: "Bestellung konnte nicht angelegt werden." };
    const orderId = order.id;

    const licenseKeys: (string | null)[] = [];
    const usedKeys = new Set<string>();
    for (const line of lines) {
      if (!line.listing.generates_license_key) {
        licenseKeys.push(null);
        continue;
      }
      const key = await generateUniqueLicenseKey(async (candidate) => {
        if (usedKeys.has(candidate)) return true;
        const { data: existingKey, error: keyError } = await supabaseAdmin
          .from("order_items")
          .select("id")
          .eq("license_key", candidate)
          .maybeSingle();
        if (keyError) throw new Error("Lizenzschlüssel konnte nicht geprüft werden.");
        return Boolean(existingKey);
      });
      usedKeys.add(key);
      licenseKeys.push(key);
    }

    const { error: itemsError } = await supabaseAdmin.from("order_items").insert(
      lines.map((line, index) => {
        const tipSplit = calculateTipSplit(line.item.tip_cents ?? 0, {
          isPro: sellerProThisMonth.get(line.listing.seller_id) ?? false,
          salesThisMonth: sellerSalesThisMonth.get(line.listing.seller_id) ?? 0,
        });
        return {
          order_id: orderId,
          listing_id: line.listing.id,
          seller_id: line.listing.seller_id,
          unit_price_cents: line.listing.price_cents,
          shipping_cents: shippingForLine(line),
          qty: line.item.qty,
          title_snapshot: line.listing.title,
          tip_cents: line.item.tip_cents ?? 0,
          creator_tip_cents: tipSplit.creatorShareCents,
          platform_tip_cents: tipSplit.creahqShareCents,
          license_type: normalizeLicenseType(line.item.license_type),
          license_key: licenseKeys[index] ?? null,
          service_package_id: line.item.package_id ?? null,
          order_bump_source_listing_id: line.item.order_bump_source_listing_id ?? null,
        };
      }),
    );
    if (itemsError) {
      console.error("[checkout] unable to save order items", itemsError);
      const { error: cancelError } = await supabaseAdmin
        .from("orders")
        .update({ status: "cancelled" })
        .eq("id", orderId);
      if (cancelError) console.error("[checkout] unable to cancel incomplete order", cancelError);
      return { error: "Die Bestellung konnte nicht vorbereitet werden." };
    }

    if (voucherCode || data.useShopCredit) {
      const { error: creditError } = await supabaseAdmin.rpc("prepare_shop_credit", { _order_id: orderId, _code: voucherCode, _use_credit: data.useShopCredit });
      if (creditError) {
        await supabaseAdmin.from("orders").update({ status: "cancelled" }).eq("id", orderId);
        return { error: "Das Shop-Guthaben ist ungültig, reserviert oder gilt nicht für diesen Warenkorb." };
      }
      const { data: preparedItems, error: preparedError } = await supabaseAdmin.from("order_items").select("listing_id,unit_price_cents").eq("order_id", orderId);
      if (preparedError || !preparedItems) {
        await supabaseAdmin.from("orders").update({ status: "cancelled" }).eq("id", orderId);
        return { error: "Das Guthaben konnte nicht berechnet werden." };
      }
      for (const line of lines) {
        const prepared = preparedItems.find(item => item.listing_id === line.listing.id);
        if (prepared) line.listing = { ...line.listing, price_cents: prepared.unit_price_cents };
      }
      totalCents = lines.reduce((sum, line) => sum + line.listing.price_cents * line.item.qty, shippingCents);
    }

    // Erst nach Rabatt und Shop-Guthaben bilden, damit order_items und Stripe dieselben Preise sehen.
    const shippingByLine = lines.map((line) => ({
      ...line,
      shippingCents: shippingForLine(line),
    }));

    const totals = calculateCheckoutTotals(
      lines.map((line) => ({
        seller_id: line.listing.seller_id,
        unit_price_cents: line.listing.price_cents,
        qty: line.item.qty,
        tip_cents: line.item.tip_cents ?? 0,
      })),
      shippingCents,
      buyerIsPro,
    );
    const protectionFeeCents = totals.protectionFeeCents;
    totalCents = totals.totalCents;
    const { error: totalUpdateError } = await supabaseAdmin
      .from("orders")
      .update({ total_cents: totalCents })
      .eq("id", orderId)
      .eq("status", "pending");
    if (totalUpdateError) {
      await supabaseAdmin.from("orders").update({ status: "cancelled" }).eq("id", orderId);
      return { error: "Der Endbetrag konnte nicht für die Zahlung vorbereitet werden." };
    }

    if (discountCode) {
      const { data: reserved, error: reserveError } = await supabaseAdmin.rpc(
        "reserve_discount_code",
        {
          _code_id: discountCode.id,
          _order_id: orderId,
        },
      );
      if (reserveError || reserved !== true) {
        if (reserveError) console.error("[checkout] unable to reserve discount code", reserveError);
        const { error: cancelError } = await supabaseAdmin
          .from("orders")
          .update({ status: "cancelled" })
          .eq("id", orderId);
        if (cancelError)
          console.error(
            "[checkout] unable to cancel order after discount reservation",
            cancelError,
          );
        return {
          error:
            "Der Rabattcode wurde inzwischen aufgebraucht oder ist abgelaufen. Bitte versuche es erneut.",
        };
      }
    }

    if (!requiresPayment(totalCents)) {
      const { data: completed, error: freeError } = await supabaseAdmin.rpc("complete_free_checkout", { _order_id: orderId });
      if (freeError || !completed) {
        await supabaseAdmin.from("orders").update({ status: "cancelled" }).eq("id", orderId);
        return { error: "Der kostenlose Kauf konnte nicht freigeschaltet werden." };
      }
      await finalizeServiceOrdersForPaidOrder(supabaseAdmin, orderId);
      return { url: `${origin}/checkout/erfolg?order=${orderId}` };
    }
    if (!secret || totalCents < 100) {
      await supabaseAdmin.from("orders").update({ status: "cancelled" }).eq("id", orderId);
      await supabaseAdmin.from("discount_code_reservations").delete().eq("order_id", orderId);
      return { error: !secret ? "Zahlungen sind wegen Wartungsarbeiten vorübergehend nicht verfügbar." : "Der verbleibende Zahlbetrag muss mindestens 1,00 € betragen. Bitte passe den Warenkorb an." };
    }

    const { default: Stripe } = await import("stripe");
    const stripe = new Stripe(secret);
    let stripeSessionId: string | null = null;

    async function cancelOrder() {
      if (stripeSessionId) {
        const { data: released, error: releaseError } = await supabaseAdmin.rpc(
          "release_checkout_order",
          {
            _order_id: orderId,
            _stripe_session_id: stripeSessionId,
          },
        );
        if (!releaseError && released) return;
        if (releaseError) console.error("[checkout] unable to release order", releaseError);
      }
      const [{ error: orderCancelError }, { error: reservationDeleteError }] = await Promise.all([
        supabaseAdmin
          .from("orders")
          .update({ status: "cancelled" })
          .eq("id", orderId)
          .eq("status", "pending"),
        supabaseAdmin.from("discount_code_reservations").delete().eq("order_id", orderId),
      ]);
      if (orderCancelError) console.error("[checkout] unable to cancel order", orderCancelError);
      if (reservationDeleteError)
        console.error("[checkout] unable to release discount reservation", reservationDeleteError);
    }

    try {
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        client_reference_id: orderId,
        metadata: {
          order_id: orderId,
          buyer_id: userId,
          ...(discountCode ? { discount_code_id: discountCode.id } : {}),
        },
        line_items: [
          ...shippingByLine.flatMap((line) => [
            ...(line.listing.price_cents > 0
              ? [{
                  quantity: line.item.qty,
                  price_data: {
                    currency,
                    unit_amount: line.listing.price_cents,
                    product_data: {
                      name: `${line.listing.title}${packageNameByListing.get(line.listing.id) ? ` · ${packageNameByListing.get(line.listing.id)}` : ""}${normalizeLicenseType(line.item.license_type) === "commercial" ? ` · ${licenseTypeLabel("commercial")}` : ""}`,
                      ...(line.listing.cover_url ? { images: [line.listing.cover_url] } : {}),
                    },
                  },
                }]
              : []),
            ...((line.item.tip_cents ?? 0) > 0
              ? [{
                  quantity: 1,
                  price_data: {
                    currency,
                    unit_amount: line.item.tip_cents ?? 0,
                    product_data: { name: `Trinkgeld für den Creator · ${line.listing.title}` },
                  },
                }]
              : []),
          ]),
          ...(shippingCents > 0
            ? [
                {
                  quantity: 1,
                  price_data: {
                    currency,
                    unit_amount: shippingCents,
                    product_data: { name: "Versandkosten" },
                  },
                },
              ]
            : []),
          ...(protectionFeeCents > 0
            ? [
                {
                  quantity: 1,
                  price_data: {
                    currency,
                    unit_amount: protectionFeeCents,
                    product_data: { name: "CreaHQ Käuferschutz" },
                  },
                },
              ]
            : []),
        ],
        ...(shippingByLine.some((line) => line.listing.kind !== "digital")
          ? { shipping_address_collection: { allowed_countries: ["DE" as const] } }
          : {}),
        success_url: `${origin}/checkout/erfolg?order=${orderId}`,
        cancel_url: `${origin}/checkout/abbruch?order=${orderId}`,
      });
      stripeSessionId = session.id;

      const { error: sessionUpdateError } = await supabaseAdmin
        .from("orders")
        .update({ stripe_session_id: session.id })
        .eq("id", orderId);
      if (sessionUpdateError) throw sessionUpdateError;

      if (discountCode) {
        const { error: reservationUpdateError } = await supabaseAdmin
          .from("discount_code_reservations")
          .update({
            stripe_session_id: session.id,
            expires_at: new Date(session.expires_at * 1000).toISOString(),
          })
          .eq("order_id", orderId);
        if (reservationUpdateError) throw reservationUpdateError;
      }

      if (!session.url) throw new Error("Stripe hat keine Checkout-URL zurückgegeben.");
      return { url: session.url };
    } catch (err) {
      console.error("[stripe] checkout session failed", err);
      if (stripeSessionId) {
        try {
          await stripe.checkout.sessions.expire(stripeSessionId);
        } catch (expireError) {
          console.error("[stripe] unable to expire checkout session", expireError);
        }
      }
      await cancelOrder();
      return {
        error: "Der Bezahlvorgang konnte nicht gestartet werden. Bitte später nochmal versuchen.",
      };
    }
  });

export const fetchOrderStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orderId: string }) => ({ orderId: String(d?.orderId ?? "") }))
  .handler(async ({ data, context }) => {
    const { data: order, error } = await context.supabase
      .from("orders")
      .select("id,total_cents,currency,status,created_at")
      .eq("id", data.orderId)
      .maybeSingle();
    if (error) throw new Error("Bestellstatus konnte nicht geladen werden.");
    return order ?? null;
  });

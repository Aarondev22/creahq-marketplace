import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Trash2, Minus, Plus, ShoppingBag, Lock, Loader2, Heart, ChevronDown, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { useCart } from "@/lib/cart";
import { useAuth } from "@/hooks/useAuth";
import { createCheckoutSession } from "@/lib/checkout.functions";
import { fetchCartOrderBumps, fetchCartRecommendations, fetchShippingEstimate, type CartOrderBump, type ListingCard } from "@/lib/listings.functions";
import { DOWNLOAD_CONSENT_TEXT } from "@/lib/checkout-rules";
import { buyerProtectionFeeCents, parseTipInputCents, validateTipCents } from "@/lib/fees";
import { licenseTypeLabel } from "@/lib/license-pricing";
import { fetchPlatformTaxMode } from "@/lib/platform-settings.functions";
import { taxNotice } from "@/lib/tax-rules";

const QUICK_TIPS = [0, 200, 500, 1000] as const;

function formatTipCents(cents: number) {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function formatEuro(cents: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);
}

export const Route = createFileRoute("/warenkorb")({
  head: () => ({
    meta: [
      { title: "Warenkorb — CreaHQ" },
      {
        name: "description",
        content:
          "Dein CreaHQ-Warenkorb: Produkte prüfen, Menge anpassen und sicher über Stripe bezahlen.",
      },
      { property: "og:title", content: "Warenkorb — CreaHQ" },
      { property: "og:description", content: "Produkte prüfen und sicher bezahlen." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CartPage,
});

function CartPage() {
  const { items, addItem, removeItem, setQty, setItemTip, totalCents } = useCart();
  const { user, loading: authLoading } = useAuth();
  const { data: taxMode = "kleinunternehmer" } = useQuery({
    queryKey: ["platform-tax-mode"],
    queryFn: () => fetchPlatformTaxMode(),
    staleTime: 5 * 60 * 1000,
  });
  const [bumps, setBumps] = useState<CartOrderBump[]>([]);
  const [recommendations, setRecommendations] = useState<(ListingCard & { seller_handle?: string | null })[]>([]);
  const cartIdsKey = items.map((item) => item.id).join(",");
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [waiver, setWaiver] = useState(false);
  const [discountCode, setDiscountCode] = useState("");
  const [useShopCredit, setUseShopCredit] = useState(false);
  const [shippingCents, setShippingCents] = useState<number | null>(null);
  const [shippingLoading, setShippingLoading] = useState(false);
  const protectionFeeCents = buyerProtectionFeeCents(totalCents);
  const totalTipCents = items.reduce((sum, item) => sum + (item.tip_cents ?? 0), 0);
  const [customTipIds, setCustomTipIds] = useState<Set<string>>(() => new Set());
  const [customTipDrafts, setCustomTipDrafts] = useState<Record<string, string>>({});
  const isCustomTip = (id: string, tipCents: number) =>
    customTipIds.has(id) || (tipCents > 0 && !QUICK_TIPS.some((quickTip) => quickTip === tipCents));
  const getCustomTipDraft = (id: string, tipCents: number) =>
    customTipDrafts[id] ?? (isCustomTip(id, tipCents) ? formatTipCents(tipCents) : "");
  const getCustomTipError = (id: string, tipCents: number) => {
    const draft = getCustomTipDraft(id, tipCents);
    if (!draft.trim()) return null;
    const parsed = parseTipInputCents(draft);
    if (parsed === null) return "Bitte einen Betrag mit höchstens zwei Nachkommastellen angeben.";
    return validateTipCents(parsed);
  };
  const hasInvalidCustomTips = items.some((item) =>
    isCustomTip(item.id, item.tip_cents ?? 0) &&
    getCustomTipError(item.id, item.tip_cents ?? 0) !== null
  );
  const hasShipping = items.some((item) => item.kind !== "digital");
  const hasUnsupportedItems = hasShipping;
  const cartIds = new Set(items.map((item) => item.id));
  const suggestedBumps = [...new Map(
    bumps
      .filter((bump) => cartIds.has(bump.source_listing_id) && !cartIds.has(bump.listing.id))
      .map((bump) => [bump.listing.id, bump] as const),
  ).values()];

  useEffect(() => {
    let active = true;
    fetchCartRecommendations({
      data: { listingIds: cartIdsKey ? cartIdsKey.split(",") : [], excludeSellerId: user?.id ?? null },
    })
      .then((result) => {
        if (active) setRecommendations(result);
      })
      .catch(() => {
        if (active) setRecommendations([]);
      });
    return () => { active = false; };
  }, [cartIdsKey, user?.id]);

  function addRecommendation(rec: ListingCard) {
    addItem({
      id: rec.id,
      title: rec.title,
      price_cents: rec.price_cents,
      cover_url: rec.cover_url,
      kind: rec.kind,
      price_model: rec.price_model,
      billing_interval: rec.billing_interval,
      license_type: "standard",
    });
    toast.success("Zum Warenkorb hinzugefügt.");
  }

  useEffect(() => {
    let active = true;
    if (!cartIdsKey) {
      setBumps([]);
      return () => { active = false; };
    }
    fetchCartOrderBumps({ data: { listingIds: cartIdsKey.split(",") } })
      .then((result) => {
        if (active) setBumps(result);
      })
      .catch((error: unknown) => {
        console.warn("Zusatz-Empfehlungen konnten nicht geladen werden.", error);
        if (active) setBumps([]);
      });
    return () => { active = false; };
  }, [cartIdsKey]);

  function chooseQuickTip(id: string, tipCents: number) {
    setCustomTipIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    setCustomTipDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setItemTip(id, tipCents);
  }

  function chooseCustomTip(id: string, currentTipCents: number) {
    setCustomTipIds((current) => new Set(current).add(id));
    setCustomTipDrafts((current) => ({
      ...current,
      [id]: currentTipCents >= 200 ? formatTipCents(currentTipCents) : "",
    }));
    if (currentTipCents < 200) setItemTip(id, 0);
  }

  function updateCustomTip(id: string, value: string) {
    setCustomTipDrafts((current) => ({ ...current, [id]: value }));
    const parsed = parseTipInputCents(value);
    setItemTip(id, parsed !== null && validateTipCents(parsed) === null ? parsed : 0);
  }

  useEffect(() => {
    let active = true;
    if (!items.length) {
      setShippingCents(0);
      return () => {
        active = false;
      };
    }
    if (items.some((item) => item.kind !== "digital")) {
      setShippingCents(0);
      setShippingLoading(false);
      return () => {
        active = false;
      };
    }

    setShippingLoading(true);
    fetchShippingEstimate({
      data: { items: items.map((item) => ({ listing_id: item.id, qty: item.qty })) },
    })
      .then(({ shippingCents: estimate }) => {
        if (active) setShippingCents(estimate);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setShippingCents(null);
        toast.error(
          error instanceof Error ? error.message : "Versandkosten konnten nicht berechnet werden.",
        );
      })
      .finally(() => {
        if (active) setShippingLoading(false);
      });

    return () => {
      active = false;
    };
  }, [items]);

  async function checkout() {
    if (busy || items.length === 0) return;
    if (hasUnsupportedItems) {
      toast.error("Entferne nicht mehr unterstützte Produkte aus dem Warenkorb.");
      return;
    }
    if (!user) {
      toast.error("Bitte melde dich zuerst an.");
      navigate({ to: "/auth", search: { mode: "signin" as const } });
      return;
    }
    if (!waiver) {
      toast.error("Bitte bestätige zuerst den Download-Hinweis.");
      return;
    }
    if (hasInvalidCustomTips) {
      toast.error("Bitte korrigiere die eigenen Trinkgeldbeträge.");
      return;
    }
    setBusy(true);
    try {
      const res = await createCheckoutSession({
        data: {
          items: items.map((i) => ({
            listing_id: i.id,
            qty: i.qty,
            offer_id: i.offer_id,
            license_type: i.license_type ?? "standard",
            ...(i.price_model === "pwyw" ? { unit_price_cents: i.base_price_cents ?? i.price_cents } : {}),
            tip_cents: i.tip_cents ?? 0,
            order_bump_source_listing_id: i.order_bump_source_listing_id,
          })),
          waiverAccepted: waiver,
          discountCode: discountCode.trim().toUpperCase() || undefined,
          useShopCredit,
        },
      });
      if ("url" in res) {
        window.location.href = res.url;
      } else {
        toast.error(res.error);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Checkout fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="page-shell py-16 sm:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <div className="mx-auto grid h-20 w-20 place-items-center rounded-[1.75rem] bg-brand-soft text-brand">
            <ShoppingBag className="h-9 w-9" />
          </div>
          <h1 className="mt-6 font-display text-3xl font-black text-brand-ink">
            Dein Warenkorb ist leer.
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Stöbere durch die Listings und leg was rein.
          </p>
          <Link
            to="/browse"
            search={{ q: "", kind: "", cat: "", min: "", max: "", sort: "new" }}
            className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-primary-foreground brand-glow transition-transform hover:scale-105"
          >
            Jetzt stöbern
          </Link>
        </div>
        {recommendations.length > 0 && (
          <div className="mt-14">
            <h2 className="font-display text-xl font-black text-brand-ink">Das könnte dir auch gefallen</h2>
            <RecommendationCards recommendations={recommendations} onAdd={addRecommendation} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="page-shell py-8 sm:py-12">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand">Dein Einkauf</p>
          <h1 className="mt-1 font-display text-3xl font-black tracking-tight text-brand-ink sm:text-4xl">Warenkorb</h1>
          <p className="mt-1 text-sm text-muted-foreground">{items.length} {items.length === 1 ? "Produkt" : "Produkte"}</p>
        </div>
        <Link
          to="/browse"
          search={{ q: "", kind: "", cat: "", min: "", max: "", sort: "new" }}
          className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-brand-ink transition-colors hover:border-brand hover:text-brand"
        >
          Weiterstöbern <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,0.72fr)] lg:gap-7">
        <section aria-label="Produkte im Warenkorb">
          <ul className="space-y-3">
            {items.map((item) => {
              const tipCents = item.tip_cents ?? 0;
              const customTip = isCustomTip(item.id, tipCents);
              return (
                <li key={item.id} className="rounded-3xl border border-border bg-card p-3.5 shadow-sm transition-colors hover:border-brand/35 sm:p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <Link
                      to="/listing/$id"
                      params={{ id: item.id }}
                      aria-label={`Produkt ansehen: ${item.title}`}
                      className="h-[4.25rem] w-[4.25rem] shrink-0 overflow-hidden rounded-2xl bg-brand-soft"
                    >
                      {item.cover_url ? (
                        <img src={item.cover_url} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span className="grid h-full w-full place-items-center"><ShoppingBag className="h-5 w-5 text-brand/70" /></span>
                      )}
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link
                        to="/listing/$id"
                        params={{ id: item.id }}
                        className="block truncate text-sm font-bold text-brand-ink hover:text-brand sm:text-base"
                      >
                        {item.title}
                      </Link>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {item.price_model === "pwyw" ? "Dein Wunschpreis · " : ""}
                        {formatEuro(item.price_cents)} pro Stück · {licenseTypeLabel(item.license_type)}
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          aria-label="Menge verringern"
                          onClick={() => setQty(item.id, item.qty - 1)}
                          className="grid h-8 w-8 place-items-center rounded-full border border-border text-brand-ink hover:bg-brand-soft"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-5 text-center text-xs font-bold tabular-nums">{item.qty}</span>
                        {item.kind !== "digital" && (
                          <button
                            type="button"
                            aria-label="Menge erhöhen"
                            onClick={() => setQty(item.id, item.qty + 1)}
                            className="grid h-8 w-8 place-items-center rounded-full border border-border text-brand-ink hover:bg-brand-soft"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2 self-stretch">
                      <strong className="text-sm font-black tabular-nums text-brand-ink sm:text-base">{formatEuro(item.price_cents * item.qty)}</strong>
                      <button
                        type="button"
                        aria-label={`${item.title} entfernen`}
                        onClick={() => removeItem(item.id)}
                        className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {item.kind !== "digital" && (
                    <p className="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-800">
                      Dieses frühere Listing ist nicht mehr verfügbar. CreaHQ unterstützt nur digitale Produkte.
                    </p>
                  )}
                  <details open={tipCents > 0 || customTip} className="mt-3 border-t border-border/70 pt-2.5">
                    <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 text-xs font-semibold text-brand-ink [&::-webkit-details-marker]:hidden">
                      <Heart className="h-4 w-4 shrink-0 text-brand" />
                      <span className="flex-1">
                        {tipCents > 0 ? `Trinkgeld für den Creator · ${formatEuro(tipCents)}` : "Trinkgeld für den Creator (optional)"}
                      </span>
                      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform" />
                    </summary>
                    <p className="mb-2 mt-1 pl-6 text-[11px] leading-4 text-muted-foreground">
                      Freiwillig und unabhängig vom Produktpreis.
                    </p>
                    <div className="flex flex-wrap gap-1.5 pl-6">
                      {[
                        { cents: 0, label: "Kein Trinkgeld" },
                        { cents: 200, label: "+2,00 €" },
                        { cents: 500, label: "+5,00 €" },
                        { cents: 1000, label: "+10,00 €" },
                      ].map((tip) => (
                        <button
                          key={tip.cents}
                          type="button"
                          aria-pressed={!customTip && tipCents === tip.cents}
                          onClick={() => chooseQuickTip(item.id, tip.cents)}
                          className={`min-h-8 rounded-full border px-3 text-[11px] font-semibold transition-colors ${
                            !customTip && tipCents === tip.cents
                              ? "border-brand bg-brand text-primary-foreground"
                              : "border-border bg-background text-brand-ink hover:border-brand/50"
                          }`}
                        >
                          {tip.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        aria-pressed={customTip}
                        onClick={() => chooseCustomTip(item.id, tipCents)}
                        className={`min-h-8 rounded-full border px-3 text-[11px] font-semibold transition-colors ${
                          customTip ? "border-brand bg-brand text-primary-foreground" : "border-border bg-background text-brand-ink hover:border-brand/50"
                        }`}
                      >
                        Eigener Betrag
                      </button>
                    </div>
                    {customTip && (
                      <div className="mt-2 max-w-xs pl-6">
                        <label htmlFor={`tip-${item.id}`} className="mb-1 block text-[11px] font-semibold text-brand-ink">
                          Eigener Betrag in Euro
                        </label>
                        <div className="relative">
                          <input
                            id={`tip-${item.id}`}
                            type="text"
                            inputMode="decimal"
                            value={getCustomTipDraft(item.id, tipCents)}
                            onChange={(event) => updateCustomTip(item.id, event.target.value)}
                            aria-invalid={Boolean(getCustomTipError(item.id, tipCents))}
                            placeholder="Mindestens 2,00"
                            className="min-h-10 w-full rounded-xl border border-border bg-background px-3 pr-8 text-sm font-semibold text-brand-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                          />
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">€</span>
                        </div>
                        {getCustomTipError(item.id, tipCents) && (
                          <p role="alert" className="mt-1 text-xs font-semibold text-destructive">{getCustomTipError(item.id, tipCents)}</p>
                        )}
                      </div>
                    )}
                  </details>
                </li>
              );
            })}
          </ul>

          {suggestedBumps.length > 0 && (
            <div className="mt-4 space-y-2">
              {suggestedBumps.map(({ listing: bump, source_listing_id }) => (
                <div key={bump.id} className="flex items-center gap-3 rounded-2xl border border-dashed border-brand/35 bg-card p-3">
                  <Link
                    to="/listing/$id"
                    params={{ id: bump.id }}
                    className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-brand-soft"
                    aria-label={`Produkt ansehen: ${bump.title}`}
                  >
                    {bump.cover_url ? (
                      <img src={bump.cover_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="grid h-full w-full place-items-center"><ShoppingBag className="h-4 w-4 text-brand/70" /></span>
                    )}
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link to="/listing/$id" params={{ id: bump.id }} className="block truncate text-sm font-bold text-brand-ink hover:text-brand">
                      Häufig dazu gekauft: {bump.title} für {formatEuro(bump.price_cents)}
                    </Link>
                    <p className="mt-0.5 text-xs text-muted-foreground">Standard-Lizenz</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      addItem({
                        id: bump.id,
                        title: bump.title,
                        price_cents: bump.price_cents,
                        cover_url: bump.cover_url,
                        kind: bump.kind,
                        price_model: bump.price_model,
                        billing_interval: bump.billing_interval,
                        license_type: "standard",
                        order_bump_source_listing_id: source_listing_id,
                      });
                      toast.success("Zur Bestellung hinzugefügt.");
                    }}
                    className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-bold text-primary-foreground hover:opacity-90"
                  >
                    <Plus className="h-4 w-4" /> Hinzufügen
                  </button>
                </div>
              ))}
            </div>
          )}

          {recommendations.length > 0 && (
            <div className="mt-8">
              <h2 className="font-display text-xl font-black text-brand-ink">Das könnte dir auch gefallen</h2>
              <RecommendationCards recommendations={recommendations} onAdd={addRecommendation} />
            </div>
          )}
        </section>

        <aside className="lg:sticky lg:top-5">
          <div className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <div className="mb-4">
              <h2 className="font-display text-lg font-black text-brand-ink">Bestellübersicht</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Alle Kosten vor dem Bezahlen im Blick.</p>
            </div>
            <div className="space-y-2.5 border-b border-border pb-4 text-sm">
              <div className="flex justify-between gap-3 text-brand-ink">
                <span>Produkte</span><strong className="tabular-nums">{formatEuro(totalCents)}</strong>
              </div>
              <div className="flex justify-between gap-3 text-muted-foreground">
                <span>CreaHQ Käuferschutz</span><strong className="tabular-nums">{formatEuro(protectionFeeCents)}</strong>
              </div>
              {totalTipCents > 0 && (
                <div className="flex justify-between gap-3 text-muted-foreground">
                  <span>Creator-Trinkgeld</span><strong className="tabular-nums">{formatEuro(totalTipCents)}</strong>
                </div>
              )}
              {hasShipping && (
                <div className="flex justify-between gap-3 text-muted-foreground">
                  <span>Versand</span>
                  <strong className="tabular-nums">{shippingLoading ? "wird berechnet …" : shippingCents === null ? "im Checkout" : formatEuro(shippingCents)}</strong>
                </div>
              )}
            </div>
            <div className="mt-4 flex items-end justify-between gap-3 rounded-2xl bg-brand-soft/70 px-4 py-3">
              <span className="text-sm font-bold text-brand-ink">Gesamt</span>
              <strong className="font-display text-2xl font-black tracking-tight text-brand tabular-nums">
                {formatEuro(totalCents + protectionFeeCents + totalTipCents + (shippingCents ?? 0))}
              </strong>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">{taxNotice(taxMode)}</p>

            <details className="mt-4 rounded-2xl border border-border px-3.5 py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-brand-ink [&::-webkit-details-marker]:hidden">
                Gutschein oder Rabattcode <ChevronDown className="h-4 w-4 text-muted-foreground" />
              </summary>
              <input
                value={discountCode}
                onChange={(event) => setDiscountCode(event.target.value.toUpperCase())}
                maxLength={40}
                aria-label="Gutschein- oder Rabattcode"
                placeholder="Code eingeben"
                className="mt-3 min-h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
              <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
                Creator-Rabattcodes und Shop-Gutscheine werden im Checkout geprüft. Plattform-Codes löst du in deinem Konto ein.
              </p>
            </details>

            <label className="mt-3 flex items-start gap-2.5 rounded-2xl border border-border px-3.5 py-3 text-xs leading-5 text-brand-ink">
              <input
                type="checkbox"
                checked={useShopCredit}
                onChange={(event) => setUseShopCredit(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--brand,#7c3aed)]"
              />
              <span>Vorhandenes Shop-Guthaben für diesen Kauf nutzen</span>
            </label>

            <label className="mt-3 flex items-start gap-2.5 text-[11px] leading-4 text-muted-foreground">
              <input
                type="checkbox"
                checked={waiver}
                onChange={(event) => setWaiver(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--brand,#7c3aed)]"
              />
              <span>{DOWNLOAD_CONSENT_TEXT}</span>
            </label>

            <button
              type="button"
              onClick={checkout}
              disabled={busy || items.length === 0 || authLoading || !waiver || hasInvalidCustomTips || hasUnsupportedItems}
              className="group relative mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground transition-all duration-300 hover:shadow-[0_0_22px_color-mix(in_oklab,var(--brand)_35%,transparent)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/4 -skew-x-12 bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 group-hover:translate-x-[600%]" />
              {busy ? <Loader2 className="relative z-10 h-4 w-4 animate-spin" /> : <Lock className="relative z-10 h-4 w-4" />}
              <span className="relative z-10">{busy ? "Checkout wird geöffnet …" : "Sicher bezahlen"}</span>
            </button>
            <p className="mt-2 text-center text-[11px] text-muted-foreground">Verschlüsselte Zahlung über Stripe.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function RecommendationCards({
  recommendations,
  onAdd,
}: {
  recommendations: (ListingCard & { seller_handle?: string | null })[];
  onAdd: (rec: ListingCard) => void;
}) {
  return (
    <div className="-mx-1 mt-3 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
      {recommendations.map((rec) => (
        <div key={rec.id} className="flex w-44 shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-border bg-card">
          <Link to="/listing/$id" params={{ id: rec.id }} className="block aspect-square overflow-hidden bg-brand-soft">
            {rec.cover_url ? (
              <img src={rec.cover_url} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="grid h-full w-full place-items-center"><ShoppingBag className="h-5 w-5 text-brand/70" /></span>
            )}
          </Link>
          <div className="flex flex-1 flex-col gap-1 p-3">
            <Link to="/listing/$id" params={{ id: rec.id }} className="line-clamp-2 text-xs font-bold text-brand-ink hover:text-brand">
              {rec.title}
            </Link>
            <p className="truncate text-[11px] text-muted-foreground">
              {rec.seller_handle ? `@${rec.seller_handle}` : "Creator"}
            </p>
            <div className="mt-auto flex items-center justify-between gap-2 pt-1">
              <span className="text-xs font-black text-brand">{formatEuro(rec.price_cents)}</span>
              <button
                type="button"
                onClick={() => onAdd(rec)}
                className="rounded-full bg-brand px-2.5 py-1 text-[10px] font-bold text-primary-foreground hover:opacity-90"
              >
                In den Warenkorb
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

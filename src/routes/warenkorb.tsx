import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Trash2, Minus, Plus, ShoppingBag, Lock, Loader2, Heart } from "lucide-react";
import { toast } from "sonner";
import { useCart } from "@/lib/cart";
import { useAuth } from "@/hooks/useAuth";
import { createCheckoutSession } from "@/lib/checkout.functions";
import { fetchShippingEstimate } from "@/lib/listings.functions";
import { buyerProtectionFeeCents, validateTipCents } from "@/lib/fees";

const QUICK_TIPS = [0, 200, 500, 1000] as const;

function parseTipCents(value: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

function formatTipCents(cents: number) {
  return (cents / 100).toFixed(2).replace(".", ",");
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
  const { items, removeItem, setQty, setItemTip, totalCents } = useCart();
  const { user, loading: authLoading } = useAuth();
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
    if (!draft.trim()) return "Bitte gib mindestens 2,00 € Trinkgeld ein.";
    const parsed = parseTipCents(draft);
    if (parsed === null) return "Bitte einen Betrag mit höchstens zwei Nachkommastellen angeben.";
    return validateTipCents(parsed);
  };
  const hasInvalidCustomTips = items.some((item) =>
    isCustomTip(item.id, item.tip_cents ?? 0) &&
    getCustomTipError(item.id, item.tip_cents ?? 0) !== null
  );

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
    const parsed = parseTipCents(value);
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
            ...(i.price_model === "pwyw" ? { unit_price_cents: i.price_cents } : {}),
            tip_cents: i.tip_cents ?? 0,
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
      <div className="mx-auto max-w-2xl px-6 py-24 text-center">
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
    );
  }

  return (
    <div className="page-shell py-12">
      <h1 className="font-display text-4xl font-black text-brand-ink">Dein Warenkorb</h1>

      <ul className="mt-8 space-y-3">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center gap-4 rounded-[1.75rem] border border-border bg-card p-4 transition-colors hover:border-brand/40"
          >
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-soft to-amber-100/40">
              {item.cover_url && (
                <img src={item.cover_url} alt={item.title} className="h-full w-full object-cover" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <Link
                to="/listing/$id"
                params={{ id: item.id }}
                className="truncate font-semibold text-brand-ink hover:text-brand"
              >
                {item.title}
              </Link>
              <div className="mt-1 text-sm text-muted-foreground">
                {item.price_model === "pwyw" ? "Dein Wunschpreis: " : ""}{(item.price_cents / 100).toFixed(2)} € · Stück
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                aria-label="Weniger"
                onClick={() => setQty(item.id, item.qty - 1)}
                className="grid h-11 w-11 place-items-center rounded-full border border-border hover:bg-brand-soft"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-6 text-center text-sm font-black">{item.qty}</span>
              {item.kind !== "digital" && (
                <button
                  aria-label="Mehr"
                  onClick={() => setQty(item.id, item.qty + 1)}
                  className="grid h-11 w-11 place-items-center rounded-full border border-border hover:bg-brand-soft"
                >
                  <Plus className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="w-20 shrink-0 text-right text-sm font-black text-brand">
              {((item.price_cents * item.qty) / 100).toFixed(2)} €
            </div>
            <button
              aria-label="Entfernen"
              onClick={() => removeItem(item.id)}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-red-50 text-red-600 hover:bg-red-100"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <div className="basis-full rounded-2xl border border-border/70 bg-surface/70 p-4">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-brand-ink">
                <Heart className="h-4 w-4 text-brand" />
                Trinkgeld für den Creator (optional)
              </div>
              <p className="mb-3 text-xs text-muted-foreground">
                80 % gehen an den Creator, 20 % an CreaHQ. Auf Trinkgeld fällt kein Käuferschutz an.
              </p>
              <div className="flex flex-wrap gap-2">
                {[
                  { cents: 0, label: "Kein Trinkgeld" },
                  { cents: 200, label: "+2,00 €" },
                  { cents: 500, label: "+5,00 €" },
                  { cents: 1000, label: "+10,00 €" },
                ].map((tip) => (
                  <button
                    key={tip.cents}
                    type="button"
                    aria-pressed={!isCustomTip(item.id, item.tip_cents ?? 0) && (item.tip_cents ?? 0) === tip.cents}
                    onClick={() => chooseQuickTip(item.id, tip.cents)}
                    className={`min-h-10 rounded-full border px-4 text-xs font-bold transition-colors ${
                      !isCustomTip(item.id, item.tip_cents ?? 0) && (item.tip_cents ?? 0) === tip.cents
                        ? "border-brand bg-brand text-primary-foreground"
                        : "border-border bg-card text-brand-ink hover:border-brand/50"
                    }`}
                  >
                    {tip.label}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={isCustomTip(item.id, item.tip_cents ?? 0)}
                  onClick={() => chooseCustomTip(item.id, item.tip_cents ?? 0)}
                  className={`min-h-10 rounded-full border px-4 text-xs font-bold transition-colors ${
                    isCustomTip(item.id, item.tip_cents ?? 0)
                      ? "border-brand bg-brand text-primary-foreground"
                      : "border-border bg-card text-brand-ink hover:border-brand/50"
                  }`}
                >
                  Eigener Betrag
                </button>
              </div>
              {isCustomTip(item.id, item.tip_cents ?? 0) && (
                <div className="mt-3 max-w-xs">
                  <label htmlFor={`tip-${item.id}`} className="mb-1 block text-xs font-semibold text-brand-ink">
                    Eigener Trinkgeldbetrag in Euro
                  </label>
                  <div className="relative">
                    <input
                      id={`tip-${item.id}`}
                      type="text"
                      inputMode="decimal"
                      value={getCustomTipDraft(item.id, item.tip_cents ?? 0)}
                      onChange={(event) => updateCustomTip(item.id, event.target.value)}
                      aria-invalid={Boolean(getCustomTipError(item.id, item.tip_cents ?? 0))}
                      placeholder="Mindestens 2,00"
                      className="min-h-11 w-full rounded-xl border border-border bg-card px-3 pr-9 text-sm font-semibold text-brand-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                    />
                    <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">€</span>
                  </div>
                  {getCustomTipError(item.id, item.tip_cents ?? 0) && (
                    <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                      {getCustomTipError(item.id, item.tip_cents ?? 0)}
                    </p>
                  )}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-8 rounded-[1.75rem] border border-border bg-gradient-to-br from-brand-soft/55 via-card to-card p-5 shadow-sm sm:p-6">
        <div className="space-y-2.5 border-b border-border/80 pb-4 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-brand-ink">
            <span>Zwischensumme der Produkte</span>
            <strong>{(totalCents / 100).toFixed(2)} €</strong>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-muted-foreground">
            <span>CreaHQ Käuferschutz (3,2 % + 0,30 €)</span>
            <strong>+{(protectionFeeCents / 100).toFixed(2)} €</strong>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-muted-foreground">
            <span>Trinkgeld gesamt</span>
            <strong>+{(totalTipCents / 100).toFixed(2)} €</strong>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-muted-foreground">
            <span>Versand</span>
            <strong>{shippingLoading ? "wird berechnet …" : shippingCents === null ? "im Checkout" : `${(shippingCents / 100).toFixed(2)} €`}</strong>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-soft/60 px-4 py-3.5">
          <div className="font-display text-base font-bold text-brand-ink sm:text-lg">Gesamtsumme vor Rabattcode</div>
          <div className="font-display text-2xl font-black tracking-tight text-brand sm:text-3xl">
            {((totalCents + protectionFeeCents + totalTipCents + (shippingCents ?? 0)) / 100).toFixed(2)} €
          </div>
        </div>
      </div>

      <label className="mt-4 block rounded-3xl border border-border bg-card p-5 text-sm font-semibold text-brand-ink">
        Shop-Gutschein oder Rabattcode
        <input
          value={discountCode}
          onChange={(event) => setDiscountCode(event.target.value.toUpperCase())}
          maxLength={40}
          placeholder="Code eingeben"
          className="mt-2 min-h-12 w-full rounded-2xl border border-border bg-background px-4 font-mono text-sm"
        />
        <span className="mt-1 block text-xs font-normal text-muted-foreground">
          Gib hier deinen Creator-Rabattcode oder Euro-Wertgutschein für diesen Shop ein.
          Plattform-Upgrades gehören unter Mein Konto → Code einlösen.
        </span>
        <span className="mt-1 block text-xs font-normal text-muted-foreground">
          Der Rabatt wird vor der Zahlung geprüft und im Checkout abgezogen.
        </span>
      </label>

      <label className="mt-3 flex items-start gap-3 rounded-3xl border border-border bg-card p-5 text-sm text-brand-ink">
        <input
          type="checkbox"
          checked={useShopCredit}
          onChange={(event) => setUseShopCredit(event.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--brand,#7c3aed)]"
        />
        <span>Vorhandenes Shop-Guthaben für diesen Kauf nutzen</span>
      </label>

      <label className="mt-4 flex items-start gap-3 rounded-3xl border border-border bg-surface p-5">
        <input
          type="checkbox"
          checked={waiver}
          onChange={(e) => setWaiver(e.target.checked)}
          className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--brand,#7c3aed)]"
        />
        <span className="text-sm text-brand-ink">
          Ich stimme ausdrücklich zu, dass mit der Ausführung des Vertrags vor Ablauf der
          Widerrufsfrist begonnen wird. Mir ist bekannt, dass ich dadurch mein Widerrufsrecht
          verliere.
        </span>
      </label>

      <button
        onClick={checkout}
        disabled={busy || items.length === 0 || authLoading || !waiver || hasInvalidCustomTips}
        className="group relative mt-4 inline-flex min-h-14 w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-brand px-6 text-base font-bold text-primary-foreground brand-glow transition-all duration-300 hover:scale-[1.01] hover:shadow-[0_0_22px_color-mix(in_oklab,var(--brand)_35%,transparent)] disabled:opacity-60"
      >
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/4 -skew-x-12 bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 group-hover:translate-x-[600%]" />
        {busy ? <Loader2 className="relative z-10 h-5 w-5 animate-spin" /> : <Lock className="relative z-10 h-5 w-5" />}
        <span className="relative z-10">{busy ? "Checkout wird geöffnet …" : "Sicher bezahlen"}</span>
      </button>
      <p className="mt-2 text-center text-xs text-muted-foreground">
        Zahlung läuft verschlüsselt über Stripe.
      </p>
    </div>
  );
}

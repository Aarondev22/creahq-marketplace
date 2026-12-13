import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Trash2, Minus, Plus, ShoppingBag, Lock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useCart } from "@/lib/cart";
import { useAuth } from "@/hooks/useAuth";
import { createCheckoutSession } from "@/lib/checkout.functions";
import { fetchShippingEstimate } from "@/lib/listings.functions";
import { buyerProtectionFeeCents } from "@/lib/fees";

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
  const { items, removeItem, setQty, totalCents } = useCart();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [waiver, setWaiver] = useState(false);
  const [discountCode, setDiscountCode] = useState("");
  const [useShopCredit, setUseShopCredit] = useState(false);
  const [shippingCents, setShippingCents] = useState<number | null>(null);
  const [shippingLoading, setShippingLoading] = useState(false);
  const protectionFeeCents = buyerProtectionFeeCents(totalCents);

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
    if (!user) {
      toast.error("Bitte melde dich zuerst an.");
      navigate({ to: "/auth", search: { mode: "signin" as const } });
      return;
    }
    if (!waiver) {
      toast.error("Bitte bestätige zuerst den Download-Hinweis.");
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
            <span>Versand</span>
            <strong>{shippingLoading ? "wird berechnet …" : shippingCents === null ? "im Checkout" : `${(shippingCents / 100).toFixed(2)} €`}</strong>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-soft/60 px-4 py-3.5">
          <div className="font-display text-base font-bold text-brand-ink sm:text-lg">Gesamtsumme vor Rabattcode</div>
          <div className="font-display text-2xl font-black tracking-tight text-brand sm:text-3xl">
            {((totalCents + protectionFeeCents + (shippingCents ?? 0)) / 100).toFixed(2)} €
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
        disabled={busy || authLoading || !waiver}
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

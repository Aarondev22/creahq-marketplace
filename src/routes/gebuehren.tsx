import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { PageShell } from "@/components/PageShell";
import { FEES, feeForSale, type ProductKind } from "@/lib/fees";
import { Store, ArrowRight } from "lucide-react";

export const Route = createFileRoute("/gebuehren")({
  head: () => ({
    meta: [
      { title: "Gebühren — CreaHQ" },
      { name: "description", content: "Keine monatliche Gebühr. Faire Provision pro Verkauf, die mit dir wächst." },
    ],
  }),
  component: FeesPage,
});

function FeesPage() {
  const [kind, setKind] = useState<ProductKind>("digital");
  const [sales, setSales] = useState(0);
  const [isPro, setIsPro] = useState(false);
  const rate = feeForSale({ kind, salesThisMonth: sales, isPro, priceCents: 2000 }).feeRate;
  const price = 2000; // 20 €
  const fee = feeForSale({ kind, salesThisMonth: sales, isPro, priceCents: price }).feeCents;

  return (
    <PageShell
      eyebrow="Gebühren"
      title="Fair pro Verkauf. Nix monatlich."
      lead="Du zahlst keine Grundgebühr. Stattdessen nehmen wir nur eine kleine Provision wenn du verkaufst — und die wird mit jedem Monat besser."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-3xl border border-brand/30 bg-brand-soft/50 p-6">
          <div className="text-xs font-bold uppercase tracking-widest text-brand">Free</div>
          <div className="mt-2 font-display text-5xl font-black text-brand-ink">{FEES.digitalStartPct}<span className="text-2xl">%</span></div>
          <div className="text-sm text-muted-foreground">+ 0,40 € · Mindestgebühr 0,60 €</div>
        </div>
        <div className="rounded-3xl border border-amber-300/60 bg-amber-100/40 p-6">
          <div className="text-xs font-bold uppercase tracking-widest text-amber-700">Pro · 4,99 € / Monat</div>
          <div className="mt-2 font-display text-5xl font-black text-brand-ink">{FEES.proDigitalStartPct}<span className="text-2xl">%</span></div>
          <div className="text-sm text-muted-foreground">+ 0,30 € · Mindestgebühr 0,50 €</div>
        </div>
      </div>

      <h2>So sinkt deine Gebühr</h2>
      <p>
        Alle <strong>{FEES.tierSize} abgeschlossenen Verkäufe</strong> sinkt die Provision um <strong>{FEES.reductionPerTier} Prozentpunkt</strong>. Bis zu vier Stufen sind möglich. Free fällt auf höchstens 11 %, Pro auf höchstens 6 %. Am 1. jedes Monats startet die Zählung neu.
      </p>

      <div className="not-prose rounded-3xl border border-border bg-card p-5">
        <div className="mb-3 text-xs font-bold uppercase tracking-widest text-brand">Rechne nach</div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setIsPro(false)}
            className={`rounded-full px-4 py-2 text-sm font-bold ${!isPro ? "bg-brand text-primary-foreground" : "border border-border bg-card text-brand-ink"}`}
          >
            Free
          </button>
          <button
            onClick={() => setIsPro(true)}
            className={`rounded-full px-4 py-2 text-sm font-bold ${isPro ? "bg-gold text-gold-foreground" : "border border-border bg-card text-brand-ink"}`}
          >
            Pro
          </button>
          <button
            onClick={() => setKind("digital")}
            className={`rounded-full px-4 py-2 text-sm font-bold ${kind === "digital" ? "bg-brand text-primary-foreground" : "border border-border bg-card text-brand-ink"}`}
          >
            Digital
          </button>
          <button
            onClick={() => setKind("physical")}
            className={`rounded-full px-4 py-2 text-sm font-bold ${kind === "physical" ? "bg-brand text-primary-foreground" : "border border-border bg-card text-brand-ink"}`}
          >
            Physisch
          </button>
        </div>
        <label className="mt-5 block text-sm font-semibold text-brand-ink">
          Verkäufe diesen Monat: <span className="text-brand">{sales}</span>
        </label>
        <input
          type="range"
          min={0}
          max={300}
          step={1}
          value={sales}
          onChange={(e) => setSales(Number(e.target.value))}
          className="mt-2 w-full accent-[oklch(var(--brand))]"
        />
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat label="Aktueller Satz" value={`${rate} %`} />
          <Stat label="Bei 20 € Produkt" value={`${(fee / 100).toFixed(2)} € Gebühr`} />
          <Stat label="Dein Auszahlungsguthaben" value={`${((price - fee) / 100).toFixed(2)} €`} />
        </div>
      </div>

      <h2>Beispiel: digitaler Shop, voll im Flow</h2>
      <ul>
        <li>Free: 0–24 Verkäufe 15 %, 25–49 14 %, 50–74 13 %, 75–99 12 %, ab 100 11 % plus 0,40 €.</li>
        <li>Pro: 0–24 Verkäufe 10 %, 25–49 9 %, 50–74 8 %, 75–99 7 %, ab 100 6 % plus 0,30 €.</li>
        <li>Mindestgebühren: Free 0,60 €, Pro 0,50 €.</li>
        <li>Am 1. des nächsten Monats startet die Staffel wieder bei 0 Verkäufen.</li>
      </ul>

      <h2>Was sonst noch?</h2>
      <ul>
        <li>Die feste Gebühr und die Prozentprovision werden pro Verkauf gemeinsam berechnet.</li>
        <li>Die Mindestgebühr schützt kleine digitale Verkäufe vor einer zu hohen Kombination aus Provision und Festbetrag.</li>
        <li>Keine CreaHQ-Setup- oder Listinggebühr für den Standard-Shop.</li>
      </ul>

      <div className="not-prose mt-10 flex flex-wrap items-center gap-3">
        <Link to="/auth" search={{ mode: "signin" as const }} className="group inline-flex items-center gap-2 rounded-full bg-brand-ink px-6 py-3 text-sm font-bold text-primary-foreground transition-transform hover:scale-105">
          <Store className="h-4 w-4" /> Shop kostenlos eröffnen
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </Link>
        <Link to="/hilfe" className="text-sm font-semibold text-brand hover:underline">Noch Fragen? →</Link>
      </div>
    </PageShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface-warm p-3">
      <div className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="font-display text-lg font-black text-brand-ink">{value}</div>
    </div>
  );
}

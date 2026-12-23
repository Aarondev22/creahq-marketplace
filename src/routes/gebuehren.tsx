import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageShell } from "@/components/PageShell";
import { FEES, feeForSale, feeProgress, feeTiers } from "@/lib/fees";
import { fetchPlatformTaxMode } from "@/lib/platform-settings.functions";
import { taxNotice } from "@/lib/tax-rules";
import { Store, ArrowRight, TrendingDown, BadgePercent } from "lucide-react";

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
  const { data: taxMode = "kleinunternehmer" } = useQuery({
    queryKey: ["platform-tax-mode"],
    queryFn: () => fetchPlatformTaxMode(),
    staleTime: 5 * 60 * 1000,
  });
  const [sales, setSales] = useState(0);
  const [isPro, setIsPro] = useState(false);
  const rate = feeForSale({ kind: "digital", salesThisMonth: sales, isPro, priceCents: 2000 }).feeRate;
  const price = 2000; // 20 €
  const fee = feeForSale({ kind: "digital", salesThisMonth: sales, isPro, priceCents: price }).feeCents;
  const progress = feeProgress(sales, isPro);
  const tiers = feeTiers(isPro);
  const maxPayoutPct = 100 - FEES.proFloorPct;

  return (
    <PageShell
      eyebrow="Gebühren"
      title="Transparente Gebühren. Keine Grundgebühr."
      lead="Der Free-Tarif hat keine monatliche Grundgebühr. Bei Verkäufen wird eine transparente Provision berechnet, die mit deinen bezahlten Verkäufen im Monat sinkt."
    >
      <div className="not-prose mb-6 overflow-hidden rounded-3xl border border-brand/30 bg-gradient-to-br from-brand-soft via-card to-surface-warm p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand text-primary-foreground">
            <TrendingDown className="h-6 w-6" />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-brand">Mehr Verkäufe, weniger Gebühr</p>
            <p className="mt-2 font-display text-3xl font-black leading-tight tracking-tight text-brand-ink sm:text-4xl">
              Bis zu {maxPayoutPct} % Auszahlung für erfolgreiche Creator
            </p>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Je {FEES.tierSize} bezahlte Verkäufe im Monat sinkt deine Provision um {FEES.reductionPerTier} Prozentpunkt. Free startet bei {FEES.digitalStartPct} %, Pro bei {FEES.proDigitalStartPct} % – die Stufe bleibt bis zum Monatsende.
            </p>
          </div>
        </div>
      </div>

      <p className="not-prose mb-4 rounded-2xl border border-border bg-card px-4 py-3 text-xs font-semibold text-muted-foreground">
        Alle Preise sind Brutto-Endpreise. {taxNotice(taxMode)}{taxMode === "regular" ? " Die MwSt. ist im Bruttopreis enthalten und wird herausgerechnet." : ""}
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-3xl border border-brand/30 bg-brand-soft/50 p-6">
          <div className="text-xs font-bold uppercase tracking-widest text-brand">Free</div>
          <div className="mt-2 font-display text-5xl font-black text-brand-ink">{FEES.digitalStartPct}<span className="text-2xl">%</span></div>
          <div className="text-sm text-muted-foreground">15 % Provision · 0,40 € Festanteil · mindestens 0,60 €</div>
        </div>
        <div className="rounded-3xl border border-amber-300/60 bg-amber-100/40 p-6">
          <div className="text-xs font-bold uppercase tracking-widest text-amber-700">Pro · 4,99 € / Monat</div>
          <div className="mt-2 font-display text-5xl font-black text-brand-ink">{FEES.proDigitalStartPct}<span className="text-2xl">%</span></div>
          <div className="text-sm text-muted-foreground">10 % Provision · 0,30 € Festanteil · mindestens 0,50 €</div>
        </div>
      </div>

      <h2>So sinkt deine Gebühr</h2>
      <p>
        Mit jeweils <strong>{FEES.tierSize} bezahlten Verkäufen</strong> sinkt die Provision um <strong>{FEES.reductionPerTier} Prozentpunkt</strong>. Es gibt bis zu fünf Stufen. Free fällt auf mindestens 10 %, Pro auf mindestens 5 %. Am ersten Tag jedes Monats beginnt die Zählung neu.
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
        </div>
        <label className="mt-5 block text-sm font-semibold text-brand-ink">
          Verkäufe diesen Monat: <span className="text-brand">{sales}</span>
        </label>
        <input
          type="range" min={0} max={300} step={1} value={sales} onChange={(e) => setSales(Number(e.target.value))} className="mt-2 w-full accent-[oklch(var(--brand))]"
        />
        <div className="mt-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-muted-foreground">
              <BadgePercent className="h-4 w-4 text-brand" /> Gebührenstufen · {isPro ? "Pro" : "Free"}
            </span>
            <span className="text-xs font-semibold text-muted-foreground">
              {progress.nextRatePct !== null
                ? `Stufe ${progress.stage + 1} von ${progress.maxStage + 1} · noch ${progress.salesToNext} Verkäufe bis ${progress.nextRatePct} %`
                : `Höchste Stufe erreicht · ${progress.ratePct} % Provision`}
            </span>
          </div>
          <ol className="flex flex-col gap-2" aria-label="Gebührenstufen">
            {tiers.map((tier) => {
              const reached = tier.stage <= progress.stage;
              const active = tier.stage === progress.stage;
              const range = tier.maxSales === null
                ? `ab ${tier.minSales} Verkäufe`
                : `${tier.minSales}–${tier.maxSales} Verkäufe`;
              return (
                <li key={tier.stage} className="flex items-center gap-3">
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-black ${
                      active
                        ? "bg-brand text-primary-foreground"
                        : reached
                          ? "bg-brand-soft text-brand"
                          : "border border-border bg-surface text-muted-foreground"
                    }`}
                  >
                    {tier.stage + 1}
                  </span>
                  <div
                    className={`flex flex-1 flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 transition-colors ${
                      active
                        ? "border-brand bg-brand-soft/60"
                        : reached
                          ? "border-brand/25 bg-card"
                          : "border-border bg-card"
                    }`}
                  >
                    <span className="text-xs font-semibold text-muted-foreground">{range}</span>
                    <span className={`font-display text-lg font-black tabular-nums ${active ? "text-brand" : "text-brand-ink"}`}>
                      {tier.ratePct} % Provision
                    </span>
                    <span className="w-full text-[11px] font-semibold text-muted-foreground sm:w-auto">
                      {100 - tier.ratePct} % Auszahlung
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface">
            <div
              className="h-full rounded-full bg-brand transition-all"
              style={{ width: `${Math.min(100, ((progress.stage + (progress.nextRatePct !== null ? 1 - progress.salesToNext / FEES.tierSize : 1)) / (FEES.tierStages + 1)) * 100)}%` }}
            />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat label="Aktueller Satz" value={`${rate} %`} />
          <Stat label="Bei 20 € Produkt" value={`${(fee / 100).toFixed(2)} € Gebühr`} />
          <Stat label="Dein Auszahlungsguthaben" value={`${((price - fee) / 100).toFixed(2)} €`} />
        </div>
      </div>

      <h2>Beispielstaffeln</h2>
      <ul>
        <li>Free: 0–24 Verkäufe 15 %, 25–49 14 %, 50–74 13 %, 75–99 12 %, 100–124 11 %, ab 125 10 % plus 0,40 €.</li>
        <li>Pro: 0–24 Verkäufe 10 %, 25–49 9 %, 50–74 8 %, 75–99 7 %, 100–124 6 %, ab 125 5 % plus 0,30 €.</li>
        <li>Mindestgebühr pro Verkauf: Free 0,60 €, Pro 0,50 €.</li>
        <li>Mindestpreis: kostenpflichtige Produkte ab 1,00 €, Gratis-Downloads ab 0,00 €.</li>
        <li>Am 1. des nächsten Monats startet die Staffel wieder bei 0 Verkäufen.</li>
      </ul>

      <h2>Weitere Kosten</h2>
      <ul>
        <li>Die feste Gebühr und die Prozentprovision werden pro Verkauf gemeinsam berechnet.</li>
        <li>Keine CreaHQ-Setup- oder Listinggebühr für den Standard-Shop.</li>
      </ul>

      <div className="not-prose mt-10 flex flex-wrap items-center gap-3">
        <Link to="/auth" search={{ mode: "signin" as const }} className="group inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-bold text-primary-foreground transition-colors hover:bg-brand/90">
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

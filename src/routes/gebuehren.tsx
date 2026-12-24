import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageShell } from "@/components/PageShell";
import { FEES, feeForSale, feeProgress, feeTiers } from "@/lib/fees";
import { fetchPlatformTaxMode } from "@/lib/platform-settings.functions";
import { taxNotice } from "@/lib/tax-rules";
import { ArrowRight, BadgePercent, Calculator, Receipt, ShieldCheck, Store, TrendingDown } from "lucide-react";

export const Route = createFileRoute("/gebuehren")({
  head: () => ({
    meta: [
      { title: "Gebühren — CreaHQ" },
      { name: "description", content: "Keine monatliche Gebühr im Free-Tarif. Faire Provision pro Verkauf, die mit dir wächst." },
    ],
  }),
  component: FeesPage,
});

const QUICK_PRICES = [500, 1000, 2000, 5000] as const;

function formatEuro(cents: number) {
  return (cents / 100).toFixed(2).replace(".", ",") + " €";
}

function parsePriceCents(value: string): number | null {
  const number = Number(value.trim().replace(",", "."));
  if (!Number.isFinite(number)) return null;
  const cents = Math.round(number * 100);
  if (cents < 100 || cents > 100_000_00) return null;
  return cents;
}

function FeesPage() {
  const { data: taxMode = "kleinunternehmer" } = useQuery({
    queryKey: ["platform-tax-mode"],
    queryFn: () => fetchPlatformTaxMode(),
    staleTime: 5 * 60 * 1000,
  });
  const [isPro, setIsPro] = useState(false);
  const [sales, setSales] = useState(0);
  const [priceCents, setPriceCents] = useState(2000);
  const [priceText, setPriceText] = useState("20,00");

  const fixedText = isPro ? "0,30 €" : "0,40 €";
  const minText = isPro ? "0,50 €" : "0,60 €";
  const startPct = isPro ? FEES.proDigitalStartPct : FEES.digitalStartPct;
  const floorPct = isPro ? FEES.proFloorPct : FEES.digitalFloorPct;

  const sale = feeForSale({ kind: "digital", salesThisMonth: sales, isPro, priceCents });
  const progress = feeProgress(sales, isPro);
  const tiers = feeTiers(isPro);
  const priceInvalid = parsePriceCents(priceText) === null;

  function choosePrice(cents: number) {
    setPriceCents(cents);
    setPriceText((cents / 100).toFixed(2).replace(".", ","));
  }

  function updatePriceText(value: string) {
    setPriceText(value);
    const parsed = parsePriceCents(value);
    if (parsed !== null) setPriceCents(parsed);
  }

  const benefits = [
    {
      icon: <Store className="h-5 w-5" />,
      title: "0 € Einstellgebühr",
      text: "Keine Setup- oder Listinggebühr für deinen Standard-Shop.",
    },
    {
      icon: <Receipt className="h-5 w-5" />,
      title: "0 € monatliche Grundgebühr",
      text: "Im Free-Tarif. Pro kostet 4,99 € im Monat und senkt die Provision.",
    },
    {
      icon: <TrendingDown className="h-5 w-5" />,
      title: "Provision sinkt alle 25 Verkäufe um 1 Prozentpunkt",
      text: "Bis zu fünf Stufen pro Monat – danach startet die Zählung neu.",
    },
  ];

  return (
    <PageShell
      eyebrow="Gebühren"
      title="Transparente Gebühren. Keine Grundgebühr."
      lead="Der Free-Tarif hat keine monatliche Grundgebühr. Pro Verkauf gilt eine Provision plus fester Anteil. Mit jedem Verkauf sinkt dein Satz."
    >
      <div className="not-prose grid gap-4 sm:grid-cols-3">
        {benefits.map((benefit) => (
          <div key={benefit.title} className="rounded-3xl border border-border bg-card p-5">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-soft text-brand">
              {benefit.icon}
            </span>
            <h2 className="mt-3 font-display text-lg font-black leading-snug text-brand-ink">{benefit.title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{benefit.text}</p>
          </div>
        ))}
      </div>

      <section className="not-prose mt-6 overflow-hidden rounded-3xl border border-brand/25 bg-gradient-to-br from-brand-soft via-card to-surface-warm p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand text-primary-foreground">
            <BadgePercent className="h-6 w-6" />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-brand">Ehrliche Gebühr statt Wunschprozent</p>
            <p className="mt-2 font-display text-3xl font-black leading-tight tracking-tight text-brand-ink sm:text-4xl">
              Bis auf 5 % Provision (+ 0,30 € Festanteil)
            </p>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Im Pro-Tarif sinkt die Provision bis auf 5 % plus 0,30 € Festanteil, mindestens 0,50 €. Im Free-Tarif bis auf 10 % plus 0,40 € Festanteil, mindestens 0,60 €. Der Festanteil bleibt immer bestehen.
            </p>
          </div>
        </div>
      </section>

      <p className="not-prose mt-4 rounded-2xl border border-border bg-card px-4 py-3 text-xs font-semibold text-muted-foreground">
        Alle Preise sind Brutto-Endpreise. {taxNotice(taxMode)}
        {taxMode === "regular" ? " Die MwSt. ist im Bruttopreis enthalten und wird herausgerechnet." : ""}
      </p>

      <div className="not-prose mt-6 grid gap-4 sm:grid-cols-2">
        <div className="flex h-full flex-col rounded-3xl border border-border bg-card p-6">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Free</span>
            <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">0 € / Monat</span>
          </div>
          <div className="mt-4 flex flex-wrap items-baseline gap-2">
            <span className="font-display text-4xl font-black text-brand-ink">{FEES.digitalStartPct} %</span>
            <span className="text-xl font-bold text-muted-foreground">→ {FEES.digitalFloorPct} %</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Provision pro Verkauf, sinkt mit den Stufen.</p>
          <ul className="mt-4 space-y-2 text-sm text-brand-ink">
            <li className="flex items-start gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /> Festanteil: + 0,40 € pro Verkauf</li>
            <li className="flex items-start gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /> Mindestgebühr: 0,60 € pro Verkauf</li>
            <li className="flex items-start gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /> Fünf Stufen: alle 25 Verkäufe − 1 Prozentpunkt</li>
          </ul>
        </div>
        <div className="flex h-full flex-col rounded-3xl border border-gold/50 bg-gold/10 p-6">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-widest text-gold-foreground">Pro</span>
            <span className="rounded-full bg-card px-3 py-1 text-xs font-bold text-brand-ink">4,99 € / Monat</span>
          </div>
          <div className="mt-4 flex flex-wrap items-baseline gap-2">
            <span className="font-display text-4xl font-black text-brand-ink">{FEES.proDigitalStartPct} %</span>
            <span className="text-xl font-bold text-muted-foreground">→ {FEES.proFloorPct} %</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Niedrigere Provision ab dem ersten Verkauf.</p>
          <ul className="mt-4 space-y-2 text-sm text-brand-ink">
            <li className="flex items-start gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /> Festanteil: + 0,30 € pro Verkauf</li>
            <li className="flex items-start gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /> Mindestgebühr: 0,50 € pro Verkauf</li>
            <li className="flex items-start gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /> Fünf Stufen: alle 25 Verkäufe − 1 Prozentpunkt</li>
          </ul>
        </div>
      </div>

      <h2>So sinkt deine Gebühr</h2>
      <p>
        Mit jeweils <strong>{FEES.tierSize} bezahlten Verkäufen</strong> sinkt die Provision um <strong>{FEES.reductionPerTier} Prozentpunkt</strong>.
        Es gibt bis zu {FEES.tierStages + 1} Stufen. Free fällt auf mindestens {FEES.digitalFloorPct} %, Pro auf mindestens {FEES.proFloorPct} %.
        Der Festanteil und die Mindestgebühr gelten in jeder Stufe. Am 1. jedes Monats beginnt die Zählung neu.
      </p>

      <div className="not-prose rounded-3xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-brand">
          <Calculator className="h-4 w-4" /> Rechne nach
        </div>

        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={!isPro}
                onClick={() => setIsPro(false)}
                className={`min-h-10 rounded-full px-4 text-sm font-bold transition-colors ${!isPro ? "bg-brand text-primary-foreground" : "border border-border bg-card text-brand-ink hover:border-brand"}`}
              >
                Free
              </button>
              <button
                type="button"
                aria-pressed={isPro}
                onClick={() => setIsPro(true)}
                className={`min-h-10 rounded-full px-4 text-sm font-bold transition-colors ${isPro ? "bg-gold text-gold-foreground" : "border border-border bg-card text-brand-ink hover:border-brand"}`}
              >
                Pro
              </button>
            </div>

            <label className="mt-5 block text-sm font-semibold text-brand-ink" htmlFor="fee-price">
              Produktpreis in Euro
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              {QUICK_PRICES.map((cents) => (
                <button
                  key={cents}
                  type="button"
                  aria-pressed={priceCents === cents}
                  onClick={() => choosePrice(cents)}
                  className={`min-h-9 rounded-full border px-3 text-xs font-bold transition-colors ${priceCents === cents ? "border-brand bg-brand-soft text-brand-ink" : "border-border bg-surface text-brand-ink hover:border-brand"}`}
                >
                  {formatEuro(cents)}
                </button>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input
                id="fee-price"
                type="text"
                inputMode="decimal"
                value={priceText}
                onChange={(event) => updatePriceText(event.target.value)}
                aria-invalid={priceInvalid}
                className="min-h-11 w-32 rounded-xl border border-border bg-background px-3 text-sm font-semibold text-brand-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
              <span className="text-sm text-muted-foreground">€ eigenes Produkt, ab 1,00 €</span>
            </div>
            {priceInvalid && (
              <p role="alert" className="mt-1 text-xs font-semibold text-destructive">Bitte einen Preis ab 1,00 € eingeben.</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-brand-ink" htmlFor="fee-sales">
              Verkäufe diesen Monat: <span className="text-brand">{sales >= 150 ? "150+" : sales}</span>
            </label>
            <input
              id="fee-sales"
              type="range"
              min={0}
              max={200}
              step={1}
              value={sales}
              onChange={(event) => setSales(Number(event.target.value))}
              className="mt-3 w-full accent-[oklch(var(--brand))]"
            />
            <div className="mt-1 flex justify-between text-[11px] font-semibold text-muted-foreground">
              <span>0</span>
              <span>25</span>
              <span>50</span>
              <span>75</span>
              <span>100</span>
              <span>125</span>
              <span>150+</span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              Aktuelle Stufe {progress.stage + 1} von {progress.maxStage + 1}. {isPro ? "Pro" : "Free"} startet bei {startPct} % und endet bei {floorPct} %.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Provision" value={`${sale.feeRate} %`} />
          <Stat label="Gebühr gesamt" value={formatEuro(sale.feeCents)} hint={`inkl. ${fixedText} Festanteil · mind. ${minText}`} />
          <Stat label="Dein Auszahlungsguthaben" value={formatEuro(sale.payoutCents)} />
          <Stat
            label="Nächste Stufe"
            value={progress.nextRatePct !== null ? `${progress.nextRatePct} %` : "Höchste Stufe"}
            hint={progress.nextRatePct !== null ? `noch ${progress.salesToNext} Verkäufe` : "kein weiterer Rabatt"}
          />
        </div>

        <div className="mt-6">
          <div className="mb-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Gebührenstufen · {isPro ? "Pro" : "Free"} · Beispiel bei {formatEuro(priceCents)}
          </div>
          <ol className="flex flex-col gap-2" aria-label="Gebührenstufen">
            {tiers.map((tier) => {
              const reached = tier.stage <= progress.stage;
              const active = tier.stage === progress.stage;
              const range = tier.maxSales === null
                ? `ab ${tier.minSales} Verkäufe`
                : `${tier.minSales}–${tier.maxSales} Verkäufe`;
              const example = feeForSale({
                kind: "digital",
                priceCents,
                salesThisMonth: tier.minSales,
                isPro,
              }).feeCents;
              return (
                <li
                  key={tier.stage}
                  className={`grid grid-cols-2 items-center gap-2 rounded-2xl border px-4 py-3 sm:grid-cols-4 ${
                    active
                      ? "border-brand bg-brand-soft/60"
                      : reached
                        ? "border-brand/25 bg-card"
                        : "border-border bg-card"
                  }`}
                >
                  <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[10px] font-black ${active ? "bg-brand text-primary-foreground" : "bg-surface text-muted-foreground"}`}>
                      {tier.stage + 1}
                    </span>
                    {range}
                  </span>
                  <span className="font-display text-lg font-black tabular-nums text-brand-ink sm:text-center">
                    {tier.ratePct} %
                  </span>
                  <span className="text-xs font-semibold text-muted-foreground sm:text-center">
                    + {fixedText} Festanteil
                  </span>
                  <span className="text-xs font-semibold text-brand-ink sm:text-right">
                    Gebühr: <strong className="tabular-nums">{formatEuro(example)}</strong>
                  </span>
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
      </div>

      <h2>Gut zu wissen</h2>
      <div className="not-prose grid gap-3 sm:grid-cols-2">
        <Note icon={<ShieldCheck className="h-4 w-4" />} title="Käuferschutz">
          3,2 % + 0,30 € pro Bestellung. Bei 0 € Warenwert ist der Käuferschutz kostenlos.
        </Note>
        <Note icon={<Receipt className="h-4 w-4" />} title="Trinkgeld">
          Gleiche gestaffelte Gebühr wie beim Verkauf (Prozent + Festanteil + Mindestgebühr). Trinkgeld ist ab 2,00 € möglich.
        </Note>
        <Note icon={<Store className="h-4 w-4" />} title="Mindestpreis">
          Kostenpflichtige Produkte ab 1,00 €. Gratis-Downloads ab 0,00 €.
        </Note>
        <Note icon={<TrendingDown className="h-4 w-4" />} title="Monatlicher Reset">
          Am 1. des nächsten Monats startet die Staffel wieder bei 0 Verkäufen.
        </Note>
        <Note icon={<BadgePercent className="h-4 w-4" />} title="Steuerhinweis">
          {taxNotice(taxMode)}{taxMode === "regular" ? " Die MwSt. ist im Bruttopreis enthalten und wird herausgerechnet." : ""}
        </Note>
        <Note icon={<BadgePercent className="h-4 w-4" />} title="Weitere Kosten">
          Die Prozentprovision und der Festanteil werden pro Verkauf gemeinsam berechnet. Es gibt keine CreaHQ-Setup- oder Listinggebühr.
        </Note>
      </div>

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

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface-warm p-3">
      <div className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="mt-0.5 font-display text-xl font-black text-brand-ink">{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function Note({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-brand">
        {icon} {title}
      </div>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</p>
    </div>
  );
}

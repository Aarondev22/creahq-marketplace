import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageShell } from "@/components/PageShell";
import {
  BUYER_PROTECTION_FIXED_CENTS,
  BUYER_PROTECTION_PERCENT,
  FEES,
  MIN_FEE_CENTS,
  MIN_TIP_CENTS,
  PRO_MIN_FEE_CENTS,
  buyerProtectionFeeCents,
  feeForSale,
  feeProgress,
  feeTiers,
} from "@/lib/fees";
import {
  FREE_LISTING_LIMIT,
  FREE_LISTING_LIMIT_UPGRADED,
  PRO_LISTING_LIMIT,
  PRO_LISTING_LIMIT_UPGRADED,
  SALES_FOR_LISTING_UPGRADE,
  STORAGE_ADDON_MAX_STEPS,
  STORAGE_ADDON_PRICE_CENTS_PER_STEP,
  STORAGE_ADDON_STEP_GB,
  getStorageQuotaLabel,
} from "@/lib/listing-limits";
import { fetchPlatformTaxMode } from "@/lib/platform-settings.functions";
import { PRO_MONTHLY_PRICE_CENTS, PRO_MONTHLY_PRICE_LABEL, taxNotice } from "@/lib/tax-rules";
import { Store, ArrowRight, TrendingDown, BadgePercent, BadgeCheck, ShieldCheck, Coins, Wallet, Percent, HardDrive, CheckCircle2, Clock } from "lucide-react";

export const Route = createFileRoute("/gebuehren")({
  head: () => ({
    meta: [
      { title: "Gebühren — CreaHQ" },
      { name: "description", content: "Null Grundgebühr. Faire Provision pro Service-Verkauf, die mit deinem Erfolg sinkt. Klare CreaHQ-Schutzgebühr im Checkout, bei Pro 0 €." },
    ],
    links: [{ rel: "canonical", href: "https://creahq.lovable.app/gebuehren" }],
  }),
  component: FeesPage,
});

const QUICK_PRICES_CENTS = [500, 1000, 2000, 5000] as const;

function euro(cents: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);
}

function parsePriceCents(raw: string): number | null {
  const normalized = raw.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

function FeesPage() {
  const { data: taxMode = "kleinunternehmer" } = useQuery({
    queryKey: ["platform-tax-mode"],
    queryFn: () => fetchPlatformTaxMode(),
    staleTime: 5 * 60 * 1000,
  });
  const [sales, setSales] = useState(0);
  const [isPro, setIsPro] = useState(false);
  const [priceCents, setPriceCents] = useState(2000);
  const [priceInput, setPriceInput] = useState("20,00");
  const [priceError, setPriceError] = useState<string | null>(null);

  const tierFixedCents = isPro ? FEES.proFixedCents : FEES.freeFixedCents;
  const sale = feeForSale({ kind: "digital", salesThisMonth: sales, isPro, priceCents });
  const progress = feeProgress(sales, isPro);
  const tiers = feeTiers(isPro);
  const nextFixedCents = isPro ? FEES.proFixedCents : FEES.freeFixedCents;
  const nextFloorPct = isPro ? FEES.proFloorPct : FEES.digitalFloorPct;

  function choosePrice(cents: number) {
    setPriceCents(cents);
    setPriceInput((cents / 100).toFixed(2).replace(".", ","));
    setPriceError(null);
  }

  function updatePriceInput(raw: string) {
    setPriceInput(raw);
    const parsed = parsePriceCents(raw);
    if (parsed === null || parsed < 100) {
      setPriceError("Bitte einen Preis ab 1,00 € eingeben (z. B. 12,50).");
      return;
    }
    setPriceError(null);
    setPriceCents(parsed);
  }

  const progressWidth = Math.min(
    100,
    ((progress.stage + (progress.nextRatePct !== null ? 1 - progress.salesToNext / FEES.tierSize : 1)) /
      (FEES.tierStages + 1)) *
      100,
  );

  return (
    <PageShell
      eyebrow="Gebühren"
      title="Faire Gebühren. Mehr für dich."
      lead="Starte kostenlos, zahle nur bei Service-Verkäufen und senke deine Provision mit jedem Erfolg. Keine versteckten Kosten, keine monatlichen Abos. Pakete, Briefing, Lieferung und 10 Tage Treuhand sind inklusive."
    >
      <div className="not-prose mb-6 overflow-hidden rounded-3xl border border-brand/30 bg-gradient-to-br from-brand-soft via-card to-surface-warm p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand text-primary-foreground">
            <TrendingDown className="h-6 w-6" />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-brand">Mehr Verkäufe, weniger Gebühr</p>
            <h2 className="mt-2 font-display text-3xl font-black leading-[1.18] pb-1 tracking-tight text-brand-ink sm:text-4xl">
              Bis auf {FEES.proFloorPct} % Provision (+ {euro(FEES.proFixedCents)} Festanteil)
            </h2>
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
              Je {FEES.tierSize} bezahlte Verkäufe im Monat sinkt deine Provision um {FEES.reductionPerTier} Prozentpunkt – automatisch. Free startet bei{" "}
              {FEES.digitalStartPct} % (+ {euro(FEES.freeFixedCents)} Festanteil), Pro bei {FEES.proDigitalStartPct} % (+{" "}
              {euro(FEES.proFixedCents)} Festanteil). Die Stufe bleibt bis zum Monatsende. Zusätzlich gilt pro Verkauf eine Mindestgebühr.
            </p>
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-xs font-bold text-brand-ink">
              <CheckCircle2 className="h-3.5 w-3.5 text-brand" /> Keine Einstellgebühr · Keine Grundgebühr im Free-Tarif · Jederzeit kündbar
            </p>
          </div>
        </div>
      </div>

      <p className="not-prose mb-6 rounded-2xl border border-border bg-card px-4 py-3 text-xs font-semibold text-muted-foreground">
        Alle Preise sind Brutto-Endpreise. {taxNotice(taxMode)}
        {taxMode === "regular" ? " Die MwSt. ist im Bruttopreis enthalten und wird herausgerechnet." : ""}
      </p>

      <div className="not-prose grid gap-4 sm:grid-cols-2">
        <CoreBenefit icon={<Coins className="h-5 w-5" />} title="0 € Einstellgebühr" text="Service-Angebot erstellen und loslegen, ohne Startkosten." />
        <CoreBenefit icon={<Store className="h-5 w-5" />} title="0 € Grundgebühr im Free-Tarif" text="Du zahlst nur, wenn du verkaufst. Kein Risiko, keine Bindung." />
        <CoreBenefit
          icon={<TrendingDown className="h-5 w-5" />}
          title={`Provision sinkt alle ${FEES.tierSize} Verkäufe um 1 Prozentpunkt`}
          text={`Free bis ${FEES.digitalFloorPct} %, Pro bis ${FEES.proFloorPct} % – automatisch pro Monat, ohne Antrag.`}
        />
        <CoreBenefit
          icon={<ShieldCheck className="h-5 w-5" />}
          title={`CreaHQ-Schutzgebühr ${String(BUYER_PROTECTION_PERCENT).replace(".", ",")} % + ${euro(BUYER_PROTECTION_FIXED_CENTS)}`}
          text="Kommt im Checkout auf den Kaufpreis drauf. Mit aktivem CreaHQ Pro zahlst du 0 € Schutzgebühr."
        />
        <CoreBenefit
          icon={<Clock className="h-5 w-5" />}
          title="10 Tage Treuhand inklusive"
          text="Erst Briefing, dann Lieferfrist, Lieferung, Überarbeitung und Abnahme – geschützt durch CreaHQ."
        />
      </div>

      <div className="not-prose mt-6 grid items-stretch gap-4 sm:grid-cols-2">
        <TariffCard
          name="Free"
          price="0 € / Monat"
          accent={false}
          rows={[
            `${FEES.digitalStartPct} % → ${FEES.digitalFloorPct} % Provision`,
            `+ ${euro(FEES.freeFixedCents)} Festanteil pro Verkauf`,
            `Mindestgebühr ${euro(MIN_FEE_CENTS)} pro Verkauf`,
            `Bis zu ${FREE_LISTING_LIMIT} Service-Angebote (ab ${SALES_FOR_LISTING_UPGRADE} Verkäufen ${FREE_LISTING_LIMIT_UPGRADED})`,
            `${getStorageQuotaLabel(false)} Speicher gesamt`,
            "Kein eigener HTML/CSS-Code",
          ]}
        />
        <TariffCard
          name="Pro"
          price={`${PRO_MONTHLY_PRICE_LABEL} / Monat`}
          accent
          rows={[
            `${FEES.proDigitalStartPct} % → ${FEES.proFloorPct} % Provision`,
            `+ ${euro(FEES.proFixedCents)} Festanteil pro Verkauf`,
            `Mindestgebühr ${euro(PRO_MIN_FEE_CENTS)} pro Verkauf`,
            `Bis zu ${PRO_LISTING_LIMIT} Service-Angebote (ab ${SALES_FOR_LISTING_UPGRADE} Verkäufen ${PRO_LISTING_LIMIT_UPGRADED})`,
            "CreaHQ-Schutzgebühr für Käufer: 0 €",
            `${getStorageQuotaLabel(true)} Speicher gesamt, optional erweiterbar`,
            "Eigener HTML/CSS-Bereich, Designs und Pro-Spotlight",
            "Abschluss aktuell nur über Aktionscode oder direkten Kontakt",
          ]}
        />
      </div>

      <h2 className="mt-10">Rechne nach</h2>
      <p className="text-muted-foreground">
        Wähle Tarif, Produktpreis und Anzahl der bezahlten Verkäufe in diesem Monat. Der Festanteil und die Mindestgebühr sind immer enthalten.
      </p>

      <div className="not-prose rounded-3xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={!isPro}
            onClick={() => setIsPro(false)}
            className={`min-h-10 rounded-full px-4 py-2 text-sm font-bold transition-colors ${
              !isPro ? "bg-brand text-primary-foreground" : "border border-border bg-card text-brand-ink hover:border-brand/50"
            }`}
          >
            Free
          </button>
          <button
            type="button"
            aria-pressed={isPro}
            onClick={() => setIsPro(true)}
            className={`min-h-10 rounded-full px-4 py-2 text-sm font-bold transition-colors ${
              isPro ? "bg-gold text-gold-foreground" : "border border-border bg-card text-brand-ink hover:border-brand/50"
            }`}
          >
            Pro · {PRO_MONTHLY_PRICE_LABEL} / Monat
          </button>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div>
            <label className="block text-sm font-semibold text-brand-ink" htmlFor="product-price">
              Service-Preis
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              {QUICK_PRICES_CENTS.map((cents) => (
                <button
                  key={cents}
                  type="button"
                  onClick={() => choosePrice(cents)}
                  aria-pressed={priceCents === cents}
                  className={`min-h-9 rounded-full border px-3.5 text-xs font-bold transition-colors ${
                    priceCents === cents
                      ? "border-brand bg-brand-soft text-brand-ink"
                      : "border-border bg-card text-muted-foreground hover:border-brand/50 hover:text-brand-ink"
                  }`}
                >
                  {cents / 100} €
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-muted-foreground">Eigene Zahl ab 1,00 €:</span>
              <div className="relative">
                <input
                  id="product-price"
                  type="text"
                  inputMode="decimal"
                  value={priceInput}
                  onChange={(event) => updatePriceInput(event.target.value)}
                  className="min-h-10 w-28 rounded-xl border border-border bg-background pl-3 pr-7 text-sm font-semibold text-brand-ink"
                  placeholder="20,00"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">€</span>
              </div>
            </div>
            {priceError && <p className="mt-2 text-xs font-semibold text-destructive">{priceError}</p>}
          </div>

          <div>
            <label className="block text-sm font-semibold text-brand-ink" htmlFor="sales-range">
              Verkäufe diesen Monat: <span className="text-brand">{sales}{sales >= 150 ? "+" : ""}</span>
            </label>
            <input
              id="sales-range"
              type="range"
              min={0}
              max={150}
              step={1}
              value={sales}
              onChange={(event) => setSales(Number(event.target.value))}
              className="mt-3 w-full accent-brand"
            />
            <div className="mt-1 flex justify-between text-xs font-semibold text-muted-foreground">
              <span>0</span>
              <span>25</span>
              <span>50</span>
              <span>75</span>
              <span>100</span>
              <span>125</span>
              <span>150+</span>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat icon={<Percent className="h-4 w-4" />} label="Provision" value={`${sale.feeRate} %`} />
          <Stat
            icon={<BadgePercent className="h-4 w-4" />}
            label="Gebühr gesamt"
            value={euro(sale.feeCents)}
            hint={`inkl. ${euro(tierFixedCents)} Festanteil / Mindestgebühr`}
          />
          <Stat
            icon={<Wallet className="h-4 w-4" />}
            label="Dein Auszahlungsguthaben"
            value={euro(sale.payoutCents)}
            hint={`bei ${euro(priceCents)} Service-Preis`}
          />
          <Stat
            icon={<TrendingDown className="h-4 w-4" />}
            label="Nächste Stufe"
            value={
              progress.nextRatePct !== null
                ? `Noch ${progress.salesToNext} Verkäufe`
                : "Höchste Stufe"
            }
            hint={
              progress.nextRatePct !== null
                ? `danach ${progress.nextRatePct} % Provision`
                : `${progress.ratePct} % Provision erreicht`
            }
          />
        </div>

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
              const range =
                tier.maxSales === null
                  ? `ab ${tier.minSales} Verkäufen`
                  : `${tier.minSales}–${tier.maxSales} Verkäufe`;
              const example = feeForSale({
                kind: "digital",
                priceCents,
                salesThisMonth: tier.minSales,
                isPro,
              });
              return (
                <li key={tier.stage} className="flex items-center gap-3">
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-black ${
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
                    className={`flex flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-2xl border px-4 py-2.5 transition-colors ${
                      active
                        ? "border-brand bg-brand-soft/60"
                        : reached
                          ? "border-brand/25 bg-card"
                          : "border-border bg-card"
                    }`}
                  >
                    <span className="min-w-28 text-xs font-semibold text-muted-foreground">{range}</span>
                    <span className={`font-display text-lg font-black tabular-nums ${active ? "text-brand" : "text-brand-ink"}`}>
                      {tier.ratePct} % Provision
                    </span>
                    <span className="text-xs font-semibold text-muted-foreground">+ {euro(nextFixedCents)} Festanteil</span>
                    <span className="text-xs font-semibold text-brand-ink">
                      Beispiel bei {euro(priceCents)}: {euro(example.feeCents)} Gebühr
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface">
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${progressWidth}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Höchste Stufe: {nextFloorPct} % Provision (+ {euro(tierFixedCents)} Festanteil). Es greift immer die Mindestgebühr von{" "}
            {euro(isPro ? PRO_MIN_FEE_CENTS : MIN_FEE_CENTS)} pro Verkauf.
          </p>
        </div>
      </div>

      <section className="not-prose mt-8 rounded-3xl border border-border bg-card p-5 sm:p-6" aria-label="CreaHQ-Schutzgebühr">
        <h2 className="inline-flex items-center gap-2 font-display text-xl font-black text-brand-ink">
          <ShieldCheck className="h-5 w-5 text-brand" /> CreaHQ-Schutzgebühr im Checkout
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Die Schutzgebühr beträgt {String(BUYER_PROTECTION_PERCENT).replace(".", ",")} % + {euro(BUYER_PROTECTION_FIXED_CENTS)} des Kaufpreises und kommt im Checkout
          auf den Kaufpreis drauf. Sie ist nicht in der Verkäufer-Provision enthalten. Bei aktivem CreaHQ Pro beträgt die Schutzgebühr 0 €.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-background p-4">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Beispiel Free</p>
            <p className="mt-1 font-display text-lg font-black text-brand-ink">
              100,00 € Kaufpreis + {euro(buyerProtectionFeeCents(10000))} Schutzgebühr = {euro(10000 + buyerProtectionFeeCents(10000))}
            </p>
          </div>
          <div className="rounded-2xl bg-background p-4">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Beispiel Pro</p>
            <p className="mt-1 font-display text-lg font-black text-brand-ink">
              100,00 € Kaufpreis + 0,00 € Schutzgebühr = 100,00 €
            </p>
          </div>
        </div>
      </section>

      <section className="not-prose mt-8 rounded-3xl border border-gold/50 bg-gold/10 p-5 sm:p-6">
        <h2 className="inline-flex items-center gap-2 font-display text-xl font-black text-brand-ink">
          <BadgeCheck className="h-5 w-5 text-gold-foreground" /> CreaHQ Pro — lohnt sich ab dem ersten Verkauf
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-brand-ink">
          Pro senkt deine Startprovision, erhöht dein Produktlimit und gibt dir mehr Speicher, Designs und Pro-Spotlight. Der Abschluss läuft aktuell über einen Aktionscode oder den direkten Kontakt – so vermeidest du Wartezeiten und bekommst alles persönlich eingerichtet.
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <Link to="/pro" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground">
            Pro ansehen <ArrowRight className="h-4 w-4" />
          </Link>
          <Link to="/redeem" className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-5 text-sm font-bold text-brand-ink hover:border-brand/50">
            Aktionscode einlösen
          </Link>
        </div>
      </section>

      <h2 className="mt-10">Gut zu wissen</h2>
      <div className="not-prose grid gap-4 sm:grid-cols-2">
        <InfoCard
          icon={<ShieldCheck className="h-5 w-5" />}
          title="Käuferschutz"
          text={`${String(BUYER_PROTECTION_PERCENT).replace(".", ",")} % + ${euro(BUYER_PROTECTION_FIXED_CENTS)} des Kaufpreises je Service-Bestellung, im Checkout zusätzlich zum Kaufpreis. Bei aktivem CreaHQ Pro: 0 €. Für das CreaHQ-Pro-Abo (${PRO_MONTHLY_PRICE_LABEL} / Monat fest) und das Speicher-Add-on fällt kein Käuferschutz an.`}
        />
        <InfoCard
          icon={<HardDrive className="h-5 w-5" />}
          title="Speicher-Add-on (nur Pro)"
          text={`Optional nur mit Pro: +${STORAGE_ADDON_STEP_GB} GB Speicher für ${euro(STORAGE_ADDON_PRICE_CENTS_PER_STEP)}/Monat (in ${STORAGE_ADDON_STEP_GB}-GB-Schritten wählbar, bis zu +${STORAGE_ADDON_MAX_STEPS * STORAGE_ADDON_STEP_GB} GB). CreaHQ Pro kostet ${euro(PRO_MONTHLY_PRICE_CENTS)}/Monat fest, das Add-on kommt mit ${euro(STORAGE_ADDON_PRICE_CENTS_PER_STEP)} je ${STORAGE_ADDON_STEP_GB} GB und Monat dazu. Ohne aktives Pro zählen Add-on-Schritte nicht.`}
        />
        <InfoCard
          icon={<Coins className="h-5 w-5" />}
          title="Trinkgeld"
          text={`Trinkgeld nutzt dieselbe gestaffelte Gebühr wie ein Verkauf (Prozent + Festanteil + Mindestgebühr). Möglich ab ${euro(MIN_TIP_CENTS)}.`}
        />
        <InfoCard
          icon={<Store className="h-5 w-5" />}
          title="Mindestpreis"
          text="Kostenpflichtige Service-Pakete starten ab 1,00 €."
        />
        <InfoCard
          icon={<TrendingDown className="h-5 w-5" />}
          title="Monatlicher Reset"
          text="Am 1. jedes Monats startet die Zählung der bezahlten Verkäufe wieder bei 0. Trinkgeld zählt nicht als Verkauf für die Stufen."
        />
        <InfoCard
          icon={<Clock className="h-5 w-5" />}
          title="Service-Ablauf"
          text="Jedes Angebot hat ein bis drei Pakete (Basic, Standard, Premium) mit Preis, Lieferzeit und Überarbeitungen. Nach dem Kauf füllt der Käufer das Briefing aus, erst dann startet die Lieferfrist."
        />
        <InfoCard
          icon={<ShieldCheck className="h-5 w-5" />}
          title="Treuhand & Abnahme"
          text="Die Zahlung bleibt 10 Tage in Treuhand. Der Käufer kann Überarbeiten anfragen (begrenzt auf die Paketanzahl) und die Leistung abnehmen. Danach wird die Bestellung abgeschlossen."
        />
      </div>

      <p className="not-prose mt-4 rounded-2xl border border-border bg-surface px-4 py-3 text-xs font-semibold text-muted-foreground">
        Steuerhinweis: {taxNotice(taxMode)} Keine Steuerberatung.
      </p>

      <div className="not-prose mt-10 flex flex-wrap items-center gap-3">
        <Link
          to="/auth"
          search={{ mode: "signin" as const }}
          className="group inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-bold text-primary-foreground transition-colors hover:bg-brand/90"
        >
          <Store className="h-4 w-4" /> Shop kostenlos eröffnen
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </Link>
        <Link to="/hilfe" className="text-sm font-semibold text-brand hover:underline">
          Noch Fragen?
        </Link>
      </div>
    </PageShell>
  );
}

function CoreBenefit({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="rounded-3xl border border-border bg-card p-5">
      <span className="grid h-10 w-10 place-items-center rounded-2xl bg-brand-soft text-brand">{icon}</span>
      <div className="mt-3 font-display text-base font-black text-brand-ink">{title}</div>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function TariffCard({
  name,
  price,
  rows,
  accent,
}: {
  name: string;
  price: string;
  rows: string[];
  accent?: boolean;
}) {
  return (
    <div
      className={`flex h-full flex-col rounded-3xl border p-6 ${
        accent ? "border-gold/60 bg-gold/10" : "border-brand/30 bg-brand-soft/50"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs font-bold uppercase tracking-widest ${accent ? "text-gold-foreground" : "text-brand"}`}>{name}</span>
        <span className="rounded-full bg-card px-3 py-1 text-xs font-bold text-brand-ink">{price}</span>
      </div>
      <ul className="mt-4 space-y-2 text-sm text-brand-ink">
        {rows.map((row) => (
          <li key={row} className="flex items-start gap-2">
            <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${accent ? "bg-gold-foreground" : "bg-brand"}`} />
            <span>{row}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Stat({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface-warm p-4">
      <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-muted-foreground">
        <span className="text-brand">{icon}</span>
        {label}
      </div>
      <div className="mt-1 font-display text-lg font-black text-brand-ink">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

function InfoCard({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="rounded-3xl border border-border bg-card p-5">
      <div className="flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-2xl bg-brand-soft text-brand">{icon}</span>
        <span className="font-display text-base font-black text-brand-ink">{title}</span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
    </div>
  );
}

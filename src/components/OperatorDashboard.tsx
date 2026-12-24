import { useEffect, useState } from "react";
import { Calculator, Download, Landmark, Receipt, ShieldCheck, TrendingUp, Wallet } from "lucide-react";
import { fetchOperatorDashboard, type OperatorDashboardData } from "@/lib/admin-dashboard.functions";
import {
  PLATFORM_TAX_MODE_LABEL,
  STRIPE_WORST_CASE_FIXED_CENTS,
  STRIPE_WORST_CASE_PERCENT,
  buildCsv,
  estimateTaxOverview,
  splitGrossForTax,
  taxNotice,
  vatLimitProgress,
} from "@/lib/tax-rules";

const FOUNDING_YEAR_KEY = "creahq.operator.foundingYear";

function euro(cents: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);
}

function euroDecimal(cents: number) {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function dateLabel(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("de-DE");
}

function readFoundingYear(currentYear: number) {
  try {
    const raw = Number(localStorage.getItem(FOUNDING_YEAR_KEY));
    if (Number.isInteger(raw) && raw >= 2000 && raw <= currentYear) return raw;
  } catch {
    /* ignore */
  }
  return currentYear;
}

export function OperatorDashboard() {
  const [data, setData] = useState<OperatorDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const currentYear = new Date().getFullYear();
  const [foundingYear, setFoundingYear] = useState(() => readFoundingYear(currentYear));

  useEffect(() => {
    let active = true;
    fetchOperatorDashboard()
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Betreiber-Daten konnten nicht geladen werden.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function updateFoundingYear(value: number) {
    const next = Number.isInteger(value) ? Math.min(currentYear, Math.max(2000, value)) : currentYear;
    setFoundingYear(next);
    try {
      localStorage.setItem(FOUNDING_YEAR_KEY, String(next));
    } catch {
      /* ignore */
    }
  }

  function exportCsv() {
    if (!data) return;
    const rows = data.orders.map((order) => {
      const { netCents, vatCents } = splitGrossForTax(order.grossCents, data.platformTaxMode);
      return [
        dateLabel(order.paidAt),
        order.orderId,
        "Digitalverkauf",
        euroDecimal(order.grossCents),
        euroDecimal(order.feeCents),
        euroDecimal(order.protectionCents),
        euroDecimal(netCents),
        euroDecimal(vatCents),
        order.buyerCountry ?? "",
        taxNotice(data.platformTaxMode),
      ];
    });
    const csv = buildCsv(
      [
        "Zeitraum",
        "Bestell-ID",
        "Typ",
        "Brutto in EUR",
        "Gebühr in EUR",
        "Käuferschutz in EUR",
        "Netto in EUR",
        "MwSt. in EUR",
        "Käuferland",
        "Steuerstatus",
      ],
      rows,
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `creahq-buchhaltung-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return <div className="mt-6 h-64 animate-pulse rounded-3xl bg-brand-soft/50" />;
  }
  if (error || !data) {
    return (
      <p role="alert" className="mt-6 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">
        {error ?? "Betreiber-Daten konnten nicht geladen werden."}
      </p>
    );
  }

  const vat = vatLimitProgress(data.yearRevenueCents, { foundingYear, currentYear });
  const monthEstimate = estimateTaxOverview(data.monthRevenueCents, data.monthPaymentCount, data.platformTaxMode, {
    paymentVolumeCents: data.monthPaymentVolumeCents,
  });
  const yearEstimate = estimateTaxOverview(data.yearRevenueCents, data.yearPaymentCount, data.platformTaxMode, {
    paymentVolumeCents: data.yearPaymentVolumeCents,
  });
  const progressTone =
    vat.status === "exceeded"
      ? "bg-destructive"
      : vat.status === "warn"
        ? "bg-gold"
        : "bg-brand";

  return (
    <div className="mt-6 space-y-6">
      <section aria-label="Betreiber-Kennzahlen" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metric icon={<Wallet className="h-5 w-5" />} label="Provisionen" value={euro(data.commissionCents)} hint={`davon ${euro(data.tipFeeCents)} Trinkgeld-Gebühren`} />
        <Metric icon={<ShieldCheck className="h-5 w-5" />} label="Käuferschutzgebühren gesamt" value={euro(data.protectionCents)} />
        <Metric icon={<Receipt className="h-5 w-5" />} label="Pro-Abo-Umsätze" value={euro(data.proSubscriptionCents)} hint={`${data.activeProCount} zahlende Abos × 4,99 € · Codes und Admin-Vergaben zählen nicht`} />
        <Metric icon={<TrendingUp className="h-5 w-5" />} label="Brutto-Gesamtvolumen (GMV)" value={euro(data.gmvCents)} hint="Produkte, Versand und Trinkgeld" />
        <Metric icon={<Landmark className="h-5 w-5" />} label="Offene Treuhand" value={euro(data.openEscrowCents)} hint="noch nicht freigegebene Bestellungen" />
        <Metric icon={<Wallet className="h-5 w-5" />} label={`Umsatz ${currentYear}`} value={euro(data.yearRevenueCents)} hint="Provisionen, Käuferschutz und Pro-Abos" />
      </section>

      <section className="rounded-3xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-black text-brand-ink">Steuerstatus der Plattform</h2>
            <p className="mt-1 text-sm text-muted-foreground">{PLATFORM_TAX_MODE_LABEL[data.platformTaxMode]} · {taxNotice(data.platformTaxMode)}</p>
          </div>
          <button
            type="button"
            onClick={exportCsv}
            disabled={data.orders.length === 0}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> CSV für Buchhaltung
          </button>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-brand-ink">
              <span>
                § 19 UStG · {vat.firstYear ? "Gründungsjahr" : "laufendes Jahr"} {currentYear} · Grenze {euro(vat.activeLimitCents)}
              </span>
              <span>{euro(data.yearRevenueCents)} / {euro(vat.activeLimitCents)}</span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface" role="progressbar" aria-valuenow={Math.round(vat.currentYearPercent)} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full rounded-full transition-all ${progressTone}`} style={{ width: `${vat.currentYearPercent}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Im Gründungsjahr gilt die aktive Grenze 25.000 €, danach 100.000 €. Keine Steuerberatung.
            </p>
            {vat.status === "warn" && (
              <p className="mt-2 rounded-2xl border border-gold/50 bg-gold/15 px-4 py-3 text-sm font-semibold text-brand-ink">
                Achtung: {Math.round(vat.currentYearPercent)} % der aktiven Grenze erreicht. Bitte steuerlich prüfen und den Steuerstatus bei Bedarf im Admin-Panel unter „Steuern“ manuell umstellen.
              </p>
            )}
            {vat.status === "exceeded" && (
              <p role="alert" className="mt-2 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">
                Die aktive Grenze von {euro(vat.activeLimitCents)} ist erreicht oder überschritten. Bitte steuerlich prüfen und den Steuerstatus im Admin-Panel unter „Steuern“ manuell umstellen (Bestätigung erforderlich).
              </p>
            )}
          </div>
          <label className="flex flex-wrap items-center gap-2 text-xs font-bold text-brand-ink">
            Gründungsjahr
            <input
              type="number"
              min={2000}
              max={currentYear}
              step={1}
              value={foundingYear}
              onChange={(event) => updateFoundingYear(Number(event.target.value))}
              className="min-h-10 w-24 rounded-xl border border-border bg-background px-3 text-sm font-semibold text-brand-ink"
            />
          </label>
        </div>
      </section>

      <section className="rounded-3xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
            <Calculator className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-xl font-black text-brand-ink">Steuer-Überblick (Richtwert)</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Umsatz aus Provisionen, Käuferschutz und Pro-Abos. Stripe im Worst Case ({STRIPE_WORST_CASE_PERCENT.toLocaleString("de-DE")} % + {(STRIPE_WORST_CASE_FIXED_CENTS / 100).toFixed(2).replace(".", ",")} € je Zahlung) auf den vollen Zahlbetrag inklusive Verkäuferanteil geschätzt. Als Zahlungen zählen Bestellungen und je zahlendes Pro-Abo eine Zahlung mit 4,99 €. Pro aus Codes oder Admin-Vergaben zählen nicht.
            </p>
          </div>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <TaxEstimateCard
            title={`Monat ${new Date().toLocaleDateString("de-DE", { month: "long", year: "numeric" })}`}
            estimate={monthEstimate}
            payments={data.monthPaymentCount}
          />
          <TaxEstimateCard title={`Jahr ${currentYear}`} estimate={yearEstimate} payments={data.yearPaymentCount} />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Richtwert zur Orientierung, keine Steuerberatung. Einkommen- und Gewerbesteuer sind nicht enthalten.
        </p>
      </section>
    </div>
  );
}

function TaxEstimateCard({ title, estimate, payments }: { title: string; estimate: ReturnType<typeof estimateTaxOverview>; payments: number }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-black text-brand-ink">{title}</h3>
        <span className="text-xs text-muted-foreground">{payments} Zahlung{payments === 1 ? "" : "en"}</span>
      </div>
      <dl className="mt-3 space-y-2 text-sm">
        <Row label="Umsatz (brutto)" value={euro(estimate.grossCents)} />
        <Row label="davon MwSt." value={euro(estimate.vatCents)} />
        <Row label="Zahlbetrag an Stripe (brutto)" value={euro(estimate.paymentVolumeCents)} />
        <Row label="Stripe (Worst Case, Schätzung)" value={`− ${euro(estimate.stripeWorstCaseCents)}`} />
        <div className="flex items-center justify-between gap-3 border-t border-border pt-2 font-bold text-brand-ink">
          <dt>Verbleibend vor ESt./GewSt.</dt>
          <dd className="tabular-nums">{euro(estimate.remainingCents)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums text-brand-ink">{value}</dd>
    </div>
  );
}

function Metric({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-3xl border border-border bg-card p-5">
      <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
        <span className="text-brand">{icon}</span> {label}
      </div>
      <div className="mt-2 font-display text-2xl font-black text-brand-ink">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

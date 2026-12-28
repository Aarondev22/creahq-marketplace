import { useEffect, useState } from "react";
import { Download, Landmark, Receipt, ShieldCheck, TrendingUp, Wallet } from "lucide-react";
import {
  fetchOperatorDashboard,
  savePlatformFoundingYear,
  type OperatorDashboardData,
} from "@/lib/admin-dashboard.functions";
import {
  KLEINUNTERNEHMER_CURRENT_YEAR_LIMIT_CENTS,
  KLEINUNTERNEHMER_FOUNDING_YEAR_LIMIT_CENTS,
  KLEINUNTERNEHMER_PREV_YEAR_LIMIT_CENTS,
  PLATFORM_TAX_MODE_LABEL,
  STRIPE_WORST_CASE_FIXED_CENTS,
  STRIPE_WORST_CASE_PERCENT,
  PRO_MONTHLY_PRICE_LABEL,
  buildCsv,
  estimateTaxCents,
  splitGrossForTax,
  taxNotice,
  vatLimitProgress,
} from "@/lib/tax-rules";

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

export function OperatorDashboard() {
  const [data, setData] = useState<OperatorDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [foundingYear, setFoundingYear] = useState<string>("");
  const [savingYear, setSavingYear] = useState(false);
  const [yearMessage, setYearMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchOperatorDashboard()
      .then((result) => {
        if (!active) return;
        setData(result);
        setFoundingYear(result.foundingYear ? String(result.foundingYear) : "");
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

  async function saveYear(value: string) {
    setSavingYear(true);
    setYearMessage(null);
    try {
      const result = await savePlatformFoundingYear({ data: { foundingYear: value === "" ? null : Number(value) } });
      setData((current) => (current ? { ...current, foundingYear: result.foundingYear } : current));
      setYearMessage(result.foundingYear ? "Gründungsjahr gespeichert." : "Gründungsjahr entfernt.");
    } catch (err) {
      setYearMessage(err instanceof Error ? err.message : "Gründungsjahr konnte nicht gespeichert werden.");
    } finally {
      setSavingYear(false);
    }
  }

  function exportElsterCsv() {
    if (!data) return;
    const rows = [
      ["1. Einnahmen (Schutzgebühren + Provisionen + Pro-Abos)", euroDecimal(data.yearIncomeCents)],
      ["2. Ausgaben (Stripe-Gebühren-Schätzung)", euroDecimal(data.yearStripeEstimateCents)],
      ["3. Gewinn", euroDecimal(data.yearProfitCents)],
    ];
    const csv = buildCsv(["ELSTER-EÜR", `Wert ${year} in EUR`], rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `creahq-elster-euer-${year}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportCsv() {
    if (!data) return;
    const rows = data.orders.map((order) => {
      const tax = splitGrossForTax(order.grossCents, data.platformTaxMode);
      return [
        dateLabel(order.paidAt),
        order.orderId,
        "Digitalverkauf",
        euroDecimal(order.grossCents),
        euroDecimal(order.protectionCents),
        euroDecimal(order.feeCents),
        euroDecimal(tax.netCents),
        euroDecimal(tax.vatCents),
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
        "Käuferschutz in EUR",
        "Gebühr in EUR",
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

  const year = new Date().getFullYear();
  const parsedFoundingYear = foundingYear === "" ? null : Number(foundingYear);
  const vat = vatLimitProgress(data.yearRevenueCents, { foundingYear: parsedFoundingYear, currentYear: year });
  const activeLimit = vat.activeLimitCents;
  const monthTax = estimateTaxCents({
    revenueCents: data.monthRevenueCents,
    paymentVolumeCents: data.monthPaymentVolumeCents,
    paymentCount: data.monthPayments,
    mode: data.platformTaxMode,
  });
  const yearTax = estimateTaxCents({
    revenueCents: data.yearRevenueCents,
    paymentVolumeCents: data.yearPaymentVolumeCents,
    paymentCount: data.yearPayments,
    mode: data.platformTaxMode,
  });
  const yearOptions = Array.from({ length: 12 }, (_, index) => year - index);
  if (parsedFoundingYear && !yearOptions.includes(parsedFoundingYear)) yearOptions.push(parsedFoundingYear);

  const barTone =
    vat.status === "exceeded" ? "bg-destructive" : vat.status === "warn" ? "bg-gold" : "bg-brand";

  return (
    <div className="mt-6 space-y-6">
      <section aria-label="Betreiber-Kennzahlen" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metric icon={<Wallet className="h-5 w-5" />} label="Provisionen" value={euro(data.commissionCents)} hint={`davon ${euro(data.tipFeeCents)} Trinkgeld-Gebühren`} />
        <Metric icon={<ShieldCheck className="h-5 w-5" />} label="Käuferschutzgebühren gesamt" value={euro(data.protectionCents)} />
        <Metric icon={<Receipt className="h-5 w-5" />} label="Pro-Abo-Umsätze" value={euro(data.proSubscriptionCents)} hint={`${data.activeProCount} bezahlte Abos × ${PRO_MONTHLY_PRICE_LABEL} (kein Pro-Checkout; Geschenk-/Code-Pro zählt nicht)`} />
        <Metric icon={<TrendingUp className="h-5 w-5" />} label="Brutto-Gesamtvolumen (GMV)" value={euro(data.gmvCents)} hint="Produkte, Versand und Trinkgeld" />
        <Metric icon={<Landmark className="h-5 w-5" />} label="Offene Treuhand" value={euro(data.openEscrowCents)} hint="noch nicht freigegebene Bestellungen" />
        <Metric icon={<Wallet className="h-5 w-5" />} label={`Umsatz ${year}`} value={euro(data.yearRevenueCents)} hint="Provisionen, Käuferschutz und Pro-Abos" />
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

        <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-brand-ink">
              <span>
                § 19 UStG · laufendes Jahr {year}
                {vat.isFoundingYear ? " · Gründungsjahr" : ""}
              </span>
              <span>{euro(data.yearRevenueCents)} / {euro(activeLimit)}</span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface" role="progressbar" aria-valuenow={Math.round(vat.currentYearPercent)} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full rounded-full transition-all ${barTone}`} style={{ width: `${vat.currentYearPercent}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {vat.isFoundingYear
                ? `Gründungsjahr: aktive Grenze ${euro(KLEINUNTERNEHMER_FOUNDING_YEAR_LIMIT_CENTS)}.`
                : `Aktive Grenze ${euro(KLEINUNTERNEHMER_CURRENT_YEAR_LIMIT_CENTS)}.`}
              {" "}Vorjahresgrenze {euro(KLEINUNTERNEHMER_PREV_YEAR_LIMIT_CENTS)}. Ein Wechsel auf Regelbesteuerung erfolgt nur manuell im Admin-Tab „Steuerstatus“.
            </p>
            {vat.status === "warn" && (
              <p className="mt-2 rounded-2xl border border-gold/50 bg-gold/15 px-4 py-3 text-sm font-semibold text-gold-foreground">
                Achtung: {Math.round(vat.currentYearPercent)} % der aktiven § 19-Grenze erreicht. Bitte steuerlich prüfen und den Wechsel im Admin-Tab „Steuerstatus“ vorbereiten.
              </p>
            )}
            {vat.status === "exceeded" && (
              <p className="mt-2 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">
                Die aktive Grenze von {euro(activeLimit)} ist überschritten. Bitte den Steuerstatus fachlich prüfen und im Admin-Tab „Steuerstatus“ manuell umschalten.
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-border bg-surface p-4">
            <label htmlFor="founding-year" className="block text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
              Gründungsjahr
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select
                id="founding-year"
                value={foundingYear}
                onChange={(event) => setFoundingYear(event.target.value)}
                className="min-h-10 rounded-xl border border-border bg-card px-3 text-sm font-semibold text-brand-ink"
              >
                <option value="">Kein Gründungsjahr</option>
                {yearOptions.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void saveYear(foundingYear)}
                disabled={savingYear}
                className="min-h-10 rounded-full bg-brand px-4 text-xs font-bold text-primary-foreground disabled:opacity-50"
              >
                {savingYear ? "Speichert …" : "Speichern"}
              </button>
            </div>
            <p className="mt-2 max-w-56 text-[11px] text-muted-foreground">
              Im Gründungsjahr gilt 25.000 €, danach 100.000 €. Kein automatischer Umschalter.
            </p>
            {yearMessage && <p className="mt-2 text-[11px] font-semibold text-brand-ink">{yearMessage}</p>}
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-border bg-card p-5 sm:p-6" aria-label="Steuer-Überblick">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-black text-brand-ink">Steuer-Überblick (Richtwert)</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Schätzung aus Provisionen, Käuferschutz und Pro-Abos. Keine Steuerberatung.
            </p>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                <th className="py-2 pr-3">Zeitraum</th>
                <th className="py-2 pr-3 text-right">Umsatz</th>
                <th className="py-2 pr-3 text-right">davon MwSt.</th>
                <th className="py-2 pr-3 text-right">Stripe (Worst Case)</th>
                <th className="py-2 text-right">Verbleibend vor ESt./GewSt.</th>
              </tr>
            </thead>
            <tbody className="text-brand-ink">
              <tr className="border-b border-border/60">
                <td className="py-2.5 pr-3 font-semibold">Dieser Monat</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{euro(monthTax.grossCents)}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{euro(monthTax.vatCents)}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{euro(monthTax.stripeFeeCents)}</td>
                <td className="py-2.5 text-right font-bold tabular-nums">{euro(monthTax.remainingCents)}</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-3 font-semibold">Laufendes Jahr {year}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{euro(yearTax.grossCents)}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{euro(yearTax.vatCents)}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{euro(yearTax.stripeFeeCents)}</td>
                <td className="py-2.5 text-right font-bold tabular-nums">{euro(yearTax.remainingCents)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Stripe-Gebühren als Puffer mit {String(STRIPE_WORST_CASE_PERCENT).replace(".", ",")} % + {euroDecimal(STRIPE_WORST_CASE_FIXED_CENTS)} € je Zahlung auf den vollen Zahlbetrag inklusive Verkäuferanteil. Bezahlte Pro-Abos würden als eigene Zahlung zählen; Geschenk- und Code-Pro sind ausgenommen. Der direkte Pro-Abschluss ist derzeit nicht verfügbar, daher fallen derzeit keine Pro-Umsätze an.
          {data.platformTaxMode === "kleinunternehmer" ? " Aktuell Kleinunternehmer: keine MwSt. ausgewiesen." : " Aktuell regelbesteuert: MwSt. ist im Umsatz enthalten und herausgerechnet."}
          {" "}Keine Steuerberatung.
        </p>
      </section>

      <section className="rounded-3xl border border-border bg-card p-5 sm:p-6" aria-label="ELSTER-EÜR-Übersicht">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-black text-brand-ink">Jahresübersicht für ELSTER (EÜR) {year}</h2>
            <p className="mt-1 text-sm text-muted-foreground">Drei Gesamtsummen für die Einnahmen-Überschuss-Rechnung. Keine Steuerberatung.</p>
          </div>
          <button
            type="button"
            onClick={exportElsterCsv}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-bold text-brand-ink hover:border-brand hover:text-brand"
          >
            <Download className="h-4 w-4" /> EÜR als CSV exportieren
          </button>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Metric icon={<Wallet className="h-5 w-5" />} label="1. Einnahmen" value={euro(data.yearIncomeCents)} hint="Schutzgebühren + Provisionen + Pro-Abos" />
          <Metric icon={<Receipt className="h-5 w-5" />} label="2. Ausgaben" value={euro(data.yearStripeEstimateCents)} hint="Stripe-Gebühren-Schätzung (Worst Case)" />
          <Metric icon={<TrendingUp className="h-5 w-5" />} label="3. Gewinn" value={euro(data.yearProfitCents)} hint="Einnahmen minus Ausgaben" />
        </div>
      </section>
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

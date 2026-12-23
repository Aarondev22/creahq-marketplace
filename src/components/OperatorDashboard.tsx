import { useEffect, useState } from "react";
import { Download, Landmark, Receipt, ShieldCheck, TrendingUp, Wallet } from "lucide-react";
import { fetchOperatorDashboard, type OperatorDashboardData } from "@/lib/admin-dashboard.functions";
import {
  KLEINUNTERNEHMER_CURRENT_YEAR_LIMIT_CENTS,
  KLEINUNTERNEHMER_PREV_YEAR_LIMIT_CENTS,
  PLATFORM_TAX_MODE_LABEL,
  buildCsv,
  taxNotice,
  vatLimitProgress,
} from "@/lib/tax-rules";

function euro(cents: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);
}

function dateLabel(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("de-DE");
}

export function OperatorDashboard() {
  const [data, setData] = useState<OperatorDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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

  function exportCsv() {
    if (!data) return;
    const rows = data.orders.map((order) => [
      dateLabel(order.paidAt),
      order.orderId,
      "Digitalverkauf",
      (order.grossCents / 100).toFixed(2).replace(".", ","),
      (order.feeCents / 100).toFixed(2).replace(".", ","),
      order.buyerCountry ?? "",
      taxNotice(data.platformTaxMode),
    ]);
    const csv = buildCsv(
      ["Zeitraum", "Bestell-ID", "Typ", "Brutto in EUR", "Gebühr in EUR", "Käuferland", "Steuerstatus"],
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

  const vat = vatLimitProgress(data.yearRevenueCents);
  const year = new Date().getFullYear();

  return (
    <div className="mt-6 space-y-6">
      <section aria-label="Betreiber-Kennzahlen" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metric icon={<Wallet className="h-5 w-5" />} label="Provisionen" value={euro(data.commissionCents)} hint={`davon ${euro(data.tipFeeCents)} Trinkgeld-Gebühren`} />
        <Metric icon={<ShieldCheck className="h-5 w-5" />} label="Käuferschutzgebühren gesamt" value={euro(data.protectionCents)} />
        <Metric icon={<Receipt className="h-5 w-5" />} label="Pro-Abo-Umsätze" value={euro(data.proSubscriptionCents)} hint={`${data.activeProCount} aktive Abos × 4,99 €`} />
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
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-brand-ink">
            <span>§ 19 UStG · laufendes Jahr {year}</span>
            <span>{euro(data.yearRevenueCents)} / {euro(KLEINUNTERNEHMER_CURRENT_YEAR_LIMIT_CENTS)}</span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface" role="progressbar" aria-valuenow={Math.round(vat.currentYearPercent)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${vat.currentYearPercent}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Vorjahresgrenze {euro(KLEINUNTERNEHMER_PREV_YEAR_LIMIT_CENTS)} · Jahresgrenze {euro(KLEINUNTERNEHMER_CURRENT_YEAR_LIMIT_CENTS)}. Bei Überschreiten Regelbesteuerung prüfen.
          </p>
          {vat.exceedsCurrentYearLimit && (
            <p className="mt-2 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">
              Die 100.000 €-Grenze für das laufende Jahr ist überschritten. Bitte Steuerstatus fachlich prüfen.
            </p>
          )}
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

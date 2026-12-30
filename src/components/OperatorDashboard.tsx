import { useEffect, useState } from "react";
import { Download, Landmark, Pencil, Plus, Receipt, ShieldCheck, Trash2, TrendingUp, Wallet } from "lucide-react";
import {
  fetchOperatorDashboard,
  saveOperatorApps,
  savePlatformFoundingYear,
  type OperatorApp,
  type OperatorAppInterval,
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

function parseEuroCents(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

export function OperatorDashboard() {
  const [data, setData] = useState<OperatorDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [foundingYear, setFoundingYear] = useState<string>("");
  const [savingYear, setSavingYear] = useState(false);
  const [yearMessage, setYearMessage] = useState<string | null>(null);
  const [apps, setApps] = useState<OperatorApp[]>([]);
  const [appId, setAppId] = useState<string | null>(null);
  const [appName, setAppName] = useState("");
  const [appAmount, setAppAmount] = useState("");
  const [appInterval, setAppInterval] = useState<OperatorAppInterval>("monthly");
  const [appNote, setAppNote] = useState("");
  const [savingApp, setSavingApp] = useState(false);
  const [appsMessage, setAppsMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchOperatorDashboard()
      .then((result) => {
        if (!active) return;
        setData(result);
        setFoundingYear(result.foundingYear ? String(result.foundingYear) : "");
        setApps(result.operatorApps ?? []);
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

  function resetAppForm() {
    setAppId(null);
    setAppName("");
    setAppAmount("");
    setAppInterval("monthly");
    setAppNote("");
  }

  async function persistApps(next: OperatorApp[]) {
    setSavingApp(true);
    setAppsMessage(null);
    try {
      const result = await saveOperatorApps({ data: { apps: next } });
      setApps(result.apps);
      setAppsMessage("Apps & Kosten gespeichert.");
      return true;
    } catch (err) {
      setAppsMessage(err instanceof Error ? err.message : "Apps & Kosten konnten nicht gespeichert werden.");
      return false;
    } finally {
      setSavingApp(false);
    }
  }

  function startEditApp(app: OperatorApp) {
    setAppId(app.id);
    setAppName(app.name);
    setAppAmount(euroDecimal(app.amountCents));
    setAppInterval(app.interval);
    setAppNote(app.note);
    setAppsMessage(null);
  }

  async function saveApp() {
    const name = appName.trim();
    if (!name) {
      setAppsMessage("Bitte einen Namen für die App oder den Dienst angeben.");
      return;
    }
    const amountCents = parseEuroCents(appAmount);
    if (amountCents === null) {
      setAppsMessage("Bitte einen gültigen Betrag in EUR angeben (z. B. 9,99).");
      return;
    }
    const app: OperatorApp = {
      id: appId ?? (globalThis.crypto?.randomUUID?.() ?? `app-${Date.now()}`),
      name,
      amountCents,
      interval: appInterval,
      note: appNote.trim(),
    };
    const next = appId ? apps.map((item) => (item.id === appId ? app : item)) : [...apps, app];
    if (await persistApps(next)) resetAppForm();
  }

  async function deleteApp(id: string) {
    if (await persistApps(apps.filter((item) => item.id !== id)) && appId === id) resetAppForm();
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
  const yearlyTotalCents = apps.reduce(
    (sum, app) => sum + (app.interval === "monthly" ? app.amountCents * 12 : app.amountCents),
    0,
  );
  const monthlyTotalCents = Math.round(
    apps.reduce((sum, app) => sum + (app.interval === "monthly" ? app.amountCents : app.amountCents / 12), 0),
  );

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
            <label htmlFor="founding-year" className="block text-xs font-bold uppercase tracking-widest text-muted-foreground">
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
            <p className="mt-2 max-w-56 text-xs text-muted-foreground">
              Im Gründungsjahr gilt 25.000 €, danach 100.000 €. Kein automatischer Umschalter.
            </p>
            {yearMessage && <p className="mt-2 text-xs font-semibold text-brand-ink">{yearMessage}</p>}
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
              <tr className="border-b border-border text-xs font-bold uppercase tracking-widest text-muted-foreground">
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

      <section className="rounded-3xl border border-border bg-card p-5 sm:p-6" aria-label="Meine Apps & Kosten">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-black text-brand-ink">Meine Apps &amp; Kosten</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Eigene Dienste und Fixkosten mit echtem Betrag. Monatlich und jährlich zusammengefasst.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="rounded-full bg-brand-soft px-3 py-1.5 font-bold text-brand-ink">Monatlich: {euro(monthlyTotalCents)}</span>
            <span className="rounded-full bg-brand-soft px-3 py-1.5 font-bold text-brand-ink">Jährlich: {euro(yearlyTotalCents)}</span>
          </div>
        </div>

        {apps.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            Noch keine Apps oder Fixkosten gespeichert.
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {apps.map((app) => (
              <li key={app.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-3">
                <div className="min-w-0">
                  <div className="font-bold text-brand-ink">{app.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {euro(app.amountCents)} {app.interval === "monthly" ? "pro Monat" : "pro Jahr"}
                    {app.note ? ` · ${app.note}` : ""}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => startEditApp(app)}
                    aria-label={`${app.name} bearbeiten`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-bold text-brand-ink hover:border-brand hover:text-brand"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Bearbeiten
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteApp(app.id)}
                    disabled={savingApp}
                    aria-label={`${app.name} löschen`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-destructive/40 bg-destructive/10 px-3 text-xs font-bold text-destructive hover:bg-destructive/15 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Löschen
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <form
          onSubmit={(event) => { event.preventDefault(); void saveApp(); }}
          className="mt-5 grid gap-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-[1.2fr_0.7fr_0.7fr_1.2fr_auto] lg:items-end"
        >
          <label className="block text-xs font-bold text-muted-foreground">
            Name
            <input
              value={appName}
              onChange={(event) => setAppName(event.target.value)}
              placeholder="z. B. Supabase"
              maxLength={80}
              className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm font-medium text-brand-ink"
            />
          </label>
          <label className="block text-xs font-bold text-muted-foreground">
            Betrag in EUR
            <input
              value={appAmount}
              onChange={(event) => setAppAmount(event.target.value)}
              inputMode="decimal"
              placeholder="9,99"
              className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm font-medium text-brand-ink"
            />
          </label>
          <label className="block text-xs font-bold text-muted-foreground">
            Rhythmus
            <select
              value={appInterval}
              onChange={(event) => setAppInterval(event.target.value === "yearly" ? "yearly" : "monthly")}
              className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm font-semibold text-brand-ink"
            >
              <option value="monthly">Monatlich</option>
              <option value="yearly">Jährlich</option>
            </select>
          </label>
          <label className="block text-xs font-bold text-muted-foreground">
            Notiz
            <input
              value={appNote}
              onChange={(event) => setAppNote(event.target.value)}
              placeholder="Optional"
              maxLength={240}
              className="mt-1.5 min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm font-medium text-brand-ink"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={savingApp}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-bold text-primary-foreground disabled:opacity-50"
            >
              {appId ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {savingApp ? "Speichert …" : appId ? "Aktualisieren" : "Hinzufügen"}
            </button>
            {appId && (
              <button
                type="button"
                onClick={resetAppForm}
                className="min-h-10 rounded-full border border-border bg-card px-4 text-xs font-bold text-brand-ink hover:border-brand"
              >
                Abbrechen
              </button>
            )}
          </div>
        </form>
        {appsMessage && <p className="mt-3 text-xs font-semibold text-brand-ink">{appsMessage}</p>}
      </section>
    </div>
  );
}

function Metric({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-3xl border border-border bg-card p-5">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
        <span className="text-brand">{icon}</span> {label}
      </div>
      <div className="mt-2 font-display text-2xl font-black text-brand-ink">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

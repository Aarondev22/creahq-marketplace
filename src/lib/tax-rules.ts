/**
 * Zentrale, browser-sichere Regeln für Steuerstatus (§ 19 UStG / MwSt.),
 * DAC7-Schwellen, Umsatzgrenzen und Bestandsanzeigen für digitale Produkte.
 */

export type PlatformTaxMode = "kleinunternehmer" | "regular";
export type SellerTaxStatus = "kleinunternehmer" | "business";

export const DEFAULT_PLATFORM_TAX_MODE: PlatformTaxMode = "kleinunternehmer";
export const PRO_MONTHLY_PRICE_CENTS = 499;
export const VAT_RATE_PERCENT = 19;

/** § 19 UStG: Vorjahresumsatz- und laufende Jahresgrenze in Brutto-Cent. */
export const KLEINUNTERNEHMER_PREV_YEAR_LIMIT_CENTS = 2_500_000;
export const KLEINUNTERNEHMER_CURRENT_YEAR_LIMIT_CENTS = 10_000_000;

/** DAC7: meldepflichtig ab mehr als 30 Verkäufen ODER mehr als 2.000 € im Kalenderjahr. */
export const DAC7_SALES_THRESHOLD = 30;
export const DAC7_REVENUE_THRESHOLD_CENTS = 200_000;

export const PLATFORM_TAX_MODE_LABEL: Record<PlatformTaxMode, string> = {
  kleinunternehmer: "Kleinunternehmer (§ 19 UStG)",
  regular: "Regelbesteuert (inkl. 19 % MwSt.)",
};

export const SELLER_TAX_STATUS_LABEL: Record<SellerTaxStatus, string> = {
  kleinunternehmer: "Kleinunternehmer (§ 19 UStG)",
  business: "Gewerblicher Verkäufer (inkl. MwSt.)",
};

export function normalizePlatformTaxMode(value: unknown): PlatformTaxMode {
  return value === "regular" ? "regular" : DEFAULT_PLATFORM_TAX_MODE;
}

export function normalizeSellerTaxStatus(value: unknown): SellerTaxStatus | null {
  return value === "kleinunternehmer" || value === "business" ? value : null;
}

/** Hinweistext zum Steuerstatus. Preise bleiben immer Brutto; MwSt. wird herausgerechnet. */
export function taxNotice(mode: PlatformTaxMode): string {
  return mode === "regular" ? "inkl. 19 % MwSt." : "Umsatzsteuerfrei gem. § 19 UStG.";
}

/** Rechnet die enthaltene MwSt. aus einem Bruttopreis heraus (kein Aufschlag). */
export function splitGrossForTax(
  grossCents: number,
  mode: PlatformTaxMode,
): { netCents: number; vatCents: number } {
  const gross = Number.isFinite(grossCents) ? Math.max(0, Math.round(grossCents)) : 0;
  if (normalizePlatformTaxMode(mode) !== "regular") return { netCents: gross, vatCents: 0 };
  const netCents = Math.round((gross * 100) / (100 + VAT_RATE_PERCENT));
  return { netCents, vatCents: gross - netCents };
}

export function isDac7Reportable(salesCount: number, revenueCents: number): boolean {
  return salesCount > DAC7_SALES_THRESHOLD || revenueCents > DAC7_REVENUE_THRESHOLD_CENTS;
}

export type Dac7Progress = {
  salesCount: number;
  revenueCents: number;
  salesPercent: number;
  revenuePercent: number;
  reportable: boolean;
  missingSales: number;
  missingRevenueCents: number;
};

export function dac7Progress(salesCount: number, revenueCents: number): Dac7Progress {
  const sales = Math.max(0, Math.floor(Number(salesCount) || 0));
  const revenue = Math.max(0, Math.round(Number(revenueCents) || 0));
  const reportable = isDac7Reportable(sales, revenue);
  return {
    salesCount: sales,
    revenueCents: revenue,
    salesPercent: Math.min(100, (sales / DAC7_SALES_THRESHOLD) * 100),
    revenuePercent: Math.min(100, (revenue / DAC7_REVENUE_THRESHOLD_CENTS) * 100),
    reportable,
    missingSales: Math.max(0, DAC7_SALES_THRESHOLD - sales),
    missingRevenueCents: Math.max(0, DAC7_REVENUE_THRESHOLD_CENTS - revenue),
  };
}

export type VatLimitStatus = "ok" | "warn" | "exceeded";

export type VatLimitProgress = {
  annualCents: number;
  prevYearLimitCents: number;
  currentYearLimitCents: number;
  activeLimitCents: number;
  firstYear: boolean;
  currentYearPercent: number;
  remainingCurrentYearCents: number;
  status: VatLimitStatus;
  exceedsPrevYearLimit: boolean;
  exceedsCurrentYearLimit: boolean;
};

/**
 * § 19 UStG: Im Gründungsjahr gilt die aktive Grenze 25.000 €,
 * danach 100.000 €. Die Ampel warnt ab 80 % und ist rot ab 100 %.
 */
export function vatLimitProgress(
  annualCents: number,
  options?: { foundingYear?: number | null; currentYear?: number },
): VatLimitProgress {
  const annual = Math.max(0, Math.round(Number(annualCents) || 0));
  const currentYear = options?.currentYear ?? new Date().getFullYear();
  const firstYear = options?.foundingYear === currentYear;
  const activeLimit = firstYear
    ? KLEINUNTERNEHMER_PREV_YEAR_LIMIT_CENTS
    : KLEINUNTERNEHMER_CURRENT_YEAR_LIMIT_CENTS;
  const rawPercent = (annual / activeLimit) * 100;
  const status: VatLimitStatus = rawPercent >= 100 ? "exceeded" : rawPercent >= 80 ? "warn" : "ok";
  return {
    annualCents: annual,
    prevYearLimitCents: KLEINUNTERNEHMER_PREV_YEAR_LIMIT_CENTS,
    currentYearLimitCents: activeLimit,
    activeLimitCents: activeLimit,
    firstYear,
    currentYearPercent: Math.min(100, rawPercent),
    remainingCurrentYearCents: Math.max(0, activeLimit - annual),
    status,
    exceedsPrevYearLimit: annual > KLEINUNTERNEHMER_PREV_YEAR_LIMIT_CENTS,
    exceedsCurrentYearLimit: annual > activeLimit,
  };
}

export const STRIPE_WORST_CASE_PERCENT = 2.9;
export const STRIPE_WORST_CASE_FIXED_CENTS = 25;

/** Herkunft von Pro: nur bezahlte Abos ('paid') zählen als Umsatz. */
export type ProSource = "paid" | "code" | "admin";

export function isPaidProSource(source: unknown): boolean {
  return source === "paid";
}

export type TaxOverviewEstimate = {
  grossCents: number;
  netCents: number;
  vatCents: number;
  paymentVolumeCents: number;
  stripeWorstCaseCents: number;
  remainingCents: number;
};

/**
 * Grobe Steuer-Schätzung: MwSt. aus Brutto herausgerechnet, Stripe im
 * Worst Case (2,9 % + 0,25 € je Zahlung) auf den vollen Zahlbetrag
 * inklusive Verkäuferanteil, Rest vor ESt./GewSt.
 * Keine Steuerberatung.
 */
export function estimateTaxOverview(
  grossCents: number,
  paymentsCount: number,
  mode: PlatformTaxMode,
  options?: { paymentVolumeCents?: number },
): TaxOverviewEstimate {
  const gross = Math.max(0, Math.round(Number(grossCents) || 0));
  const payments = Math.max(0, Math.floor(Number(paymentsCount) || 0));
  const paymentVolume =
    options?.paymentVolumeCents === undefined
      ? gross
      : Math.max(0, Math.round(Number(options.paymentVolumeCents) || 0));
  const { netCents, vatCents } = splitGrossForTax(gross, mode);
  const stripeWorstCaseCents =
    paymentVolume === 0 || payments === 0
      ? 0
      : Math.round((paymentVolume * STRIPE_WORST_CASE_PERCENT) / 100) +
        STRIPE_WORST_CASE_FIXED_CENTS * payments;
  return {
    grossCents: gross,
    netCents,
    vatCents,
    paymentVolumeCents: paymentVolume,
    stripeWorstCaseCents,
    remainingCents: netCents - stripeWorstCaseCents,
  };
}

export type StockStatusKind = "unlimited" | "single" | "limited" | "sold_out";

export type StockStatus = {
  kind: StockStatusKind;
  stock: number | null;
  label: string;
  canBuy: boolean;
};

export function normalizeStock(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(0, Math.floor(number));
}

/** Bestandsanzeige: null = unbegrenzt, 1 = Einzelstück, >1 = begrenzt, 0 = ausverkauft. */
export function stockStatus(value: unknown): StockStatus {
  const stock = normalizeStock(value);
  if (stock === null) return { kind: "unlimited", stock: null, label: "Unbegrenzt", canBuy: true };
  if (stock <= 0) return { kind: "sold_out", stock: 0, label: "Ausverkauft", canBuy: false };
  if (stock === 1) return { kind: "single", stock: 1, label: "Einzelstück", canBuy: true };
  return { kind: "limited", stock, label: `Noch ${stock} verfügbar`, canBuy: true };
}

/** Serverseitige Kaufprüfung: lehnt ausverkaufte Produkte verständlich ab. */
export function stockPurchaseError(stockValue: unknown, title?: string): string | null {
  if (normalizeStock(stockValue) !== 0) return null;
  const name = String(title ?? "").trim();
  return name
    ? `„${name}“ ist ausverkauft und kann nicht mehr gekauft werden.`
    : "Dieses Produkt ist ausverkauft und kann nicht mehr gekauft werden.";
}

export type StockInputResult =
  | { ok: true; stock: number | null }
  | { ok: false; error: string };

/** Formulareingabe: leer = unbegrenzt, sonst ganze Zahl >= 1 (z. B. 1 für Einzelstück). */
export function parseStockInput(raw: unknown): StockInputResult {
  const text = String(raw ?? "").trim();
  if (!text) return { ok: true, stock: null };
  if (!/^\d+$/.test(text)) {
    return { ok: false, error: "Bitte eine ganze Stückzahl ab 1 angeben oder „Unbegrenzt“ wählen." };
  }
  const stock = Number(text);
  if (!Number.isSafeInteger(stock) || stock < 1) {
    return { ok: false, error: "Begrenzte Stückzahl muss mindestens 1 betragen." };
  }
  return { ok: true, stock };
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV mit Semikolon (deutsches Excel), inklusive Kopfzeile. */
export function buildCsv(
  headers: readonly string[],
  rows: readonly (readonly (string | number | null | undefined)[])[],
): string {
  const lines = [headers.map(csvCell).join(";")];
  for (const row of rows) lines.push(row.map(csvCell).join(";"));
  return `\uFEFF${lines.join("\r\n")}`;
}

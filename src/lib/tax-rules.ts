/**
 * Zentrale, browser-sichere Regeln für Steuerstatus (§ 19 UStG / MwSt.),
 * DAC7-Schwellen, Umsatzgrenzen und Bestandsanzeigen für digitale Produkte.
 */

export type PlatformTaxMode = "kleinunternehmer" | "regular";
export type SellerTaxStatus = "kleinunternehmer" | "business";

export const DEFAULT_PLATFORM_TAX_MODE: PlatformTaxMode = "kleinunternehmer";
export const PRO_MONTHLY_PRICE_CENTS = 549;
export const PRO_MONTHLY_PRICE_LABEL = "5,49 €";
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

/** § 19 UStG: im Gründungsjahr gilt 25.000 €, danach 100.000 € als aktive Grenze. */
export const KLEINUNTERNEHMER_FOUNDING_YEAR_LIMIT_CENTS = 2_500_000;
export type VatLimitStatus = "ok" | "warn" | "exceeded";

export type VatLimitProgress = {
  annualCents: number;
  prevYearLimitCents: number;
  currentYearLimitCents: number;
  activeLimitCents: number;
  foundingYear: number | null;
  isFoundingYear: boolean;
  currentYearPercent: number;
  remainingCurrentYearCents: number;
  exceedsPrevYearLimit: boolean;
  exceedsCurrentYearLimit: boolean;
  status: VatLimitStatus;
};

export function vatLimitProgress(
  annualCents: number,
  options?: { foundingYear?: number | null; currentYear?: number },
): VatLimitProgress {
  const annual = Math.max(0, Math.round(Number(annualCents) || 0));
  const currentYear = options?.currentYear ?? new Date().getFullYear();
  const foundingYear =
    typeof options?.foundingYear === "number" && Number.isFinite(options.foundingYear)
      ? Math.floor(options.foundingYear)
      : null;
  const isFoundingYear = foundingYear === currentYear;
  const activeLimitCents = isFoundingYear
    ? KLEINUNTERNEHMER_FOUNDING_YEAR_LIMIT_CENTS
    : KLEINUNTERNEHMER_CURRENT_YEAR_LIMIT_CENTS;
  const percent = (annual / activeLimitCents) * 100;
  const status: VatLimitStatus = percent >= 100 ? "exceeded" : percent >= 80 ? "warn" : "ok";
  return {
    annualCents: annual,
    prevYearLimitCents: KLEINUNTERNEHMER_PREV_YEAR_LIMIT_CENTS,
    currentYearLimitCents: activeLimitCents,
    activeLimitCents,
    foundingYear,
    isFoundingYear,
    currentYearPercent: Math.min(100, percent),
    remainingCurrentYearCents: Math.max(0, activeLimitCents - annual),
    exceedsPrevYearLimit: annual > KLEINUNTERNEHMER_PREV_YEAR_LIMIT_CENTS,
    exceedsCurrentYearLimit: annual > activeLimitCents,
    status,
  };
}

/** Fortlaufende Beleg-/Rechnungsnummer: INV-YYYY-NNNN bzw. MP-YYYY-NNNN. */
export function formatInvoiceNumber(prefix: "INV" | "MP", year: number, sequence: number): string {
  const safeYear = Math.max(2000, Math.floor(Number(year) || 0));
  const safeSeq = Math.max(1, Math.floor(Number(sequence) || 0));
  return `${prefix}-${safeYear}-${String(safeSeq).padStart(4, "0")}`;
}

export const STRIPE_WORST_CASE_PERCENT = 2.9;
export const STRIPE_WORST_CASE_FIXED_CENTS = 25;

export type TaxEstimate = {
  grossCents: number;
  netCents: number;
  vatCents: number;
  stripeFeeCents: number;
  remainingCents: number;
  paymentCount: number;
  paymentVolumeCents: number;
};

/**
 * Grobe Steuer-Schätzung (keine Steuerberatung): MwSt. wird aus dem Plattformumsatz
 * herausgerechnet. Stripe-Gebühren werden als Worst-Case-Puffer (2,9 % + 0,25 € je Zahlung)
 * auf den vollen Zahlbetrag inklusive Verkäuferanteil berechnet. Pro-Abos zählen als eigene
 * Zahlung und sind im Zahlbetrag enthalten.
 */
export function estimateTaxCents(input: {
  revenueCents: number;
  paymentVolumeCents?: number;
  paymentCount?: number;
  mode: PlatformTaxMode;
}): TaxEstimate {
  const gross = Math.max(0, Math.round(Number(input.revenueCents) || 0));
  const volume = Math.max(
    0,
    Math.round(Number(input.paymentVolumeCents ?? input.revenueCents) || 0),
  );
  const payments = Math.max(0, Math.floor(Number(input.paymentCount) || 0));
  const { netCents, vatCents } = splitGrossForTax(gross, input.mode);
  const stripeFeeCents =
    Math.round((volume * STRIPE_WORST_CASE_PERCENT) / 100) + payments * STRIPE_WORST_CASE_FIXED_CENTS;
  return {
    grossCents: gross,
    netCents,
    vatCents,
    stripeFeeCents,
    remainingCents: Math.max(0, netCents - stripeFeeCents),
    paymentCount: payments,
    paymentVolumeCents: volume,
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

export const TAXPOOL_CSV_HEADERS = [
  "Datum",
  "Belegnummer",
  "Beschreibung",
  "Brutto_EUR",
  "Gebuehr_EUR",
  "Netto_EUR",
  "Typ",
  "Status",
] as const;

export type TaxpoolRow = {
  date: string;
  voucherNumber: string;
  description: string;
  grossCents: number;
  feeCents: number;
  type: string;
  status: string;
};

/** CSV für den Textdatei-/CSV-Import in Taxpool (UTF-8, Semikolon, deutsche Spalten). */
export function buildTaxpoolCsv(rows: readonly TaxpoolRow[]): string {
  const euro = (cents: number) => (Math.max(0, Math.round(cents)) / 100).toFixed(2).replace(".", ",");
  return buildCsv(
    TAXPOOL_CSV_HEADERS,
    rows.map((row) => {
      const gross = Math.max(0, Math.round(row.grossCents));
      const fee = Math.max(0, Math.min(gross, Math.round(row.feeCents)));
      return [
        row.date,
        row.voucherNumber,
        row.description,
        euro(gross),
        euro(fee),
        euro(gross - fee),
        row.type,
        row.status,
      ];
    }),
  );
}

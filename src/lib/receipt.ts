import { buyerProtectionFeeCents } from "@/lib/fees";
import { formatEuro } from "@/lib/format";
import { licenseTypeLabel, type LicenseType } from "@/lib/license-pricing";
import { splitGrossForTax, taxNotice, type PlatformTaxMode, type SellerTaxStatus } from "@/lib/tax-rules";

export const CREAHQ_COMPANY = {
  name: "CreaHQ (Aaron Petermeier)",
  address: "Falkenweg 6, 89284 Pfaffenhofen an der Roth, Deutschland",
  email: "supportcreahq@gmail.com",
};

export type ReceiptOrder = {
  id: string;
  created_at: string;
  status: string;
  total_cents: number;
  shipping_cents: number;
  discount_cents: number;
  shop_credit_cents: number;
  invoice_number?: string | null;
  items: {
    id: string;
    title: string;
    qty: number;
    unit_price_cents: number;
    license_type: LicenseType;
    license_key: string | null;
    tip_cents: number;
  }[];
};

export type ReceiptOptions = {
  invoiceNumber?: string | null;
  platformTaxMode?: PlatformTaxMode;
  sellerTaxStatus?: SellerTaxStatus | null;
  sellerName?: string | null;
  sellerAddress?: string | null;
  sellerIsBusiness?: boolean;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function taxBlock(grossCents: number, mode: PlatformTaxMode): string {
  const { netCents, vatCents } = splitGrossForTax(grossCents, mode);
  if (mode === "regular") {
    return `<div>Netto: ${escapeHtml(formatEuro(netCents))} · MwSt. 19 %: ${escapeHtml(formatEuro(vatCents))} · Brutto: ${escapeHtml(formatEuro(grossCents))}</div>`;
  }
  return `<div>${escapeHtml(taxNotice(mode))}</div>`;
}

/**
 * Dokument 1: Kaufbeleg (Kombi-Beleg) – sofort beim Kauf, on-the-fly erzeugt.
 * Teil A: Produktpreis (Verkäufer), Teil B: Käuferschutzgebühr 3,2 % + 0,30 € (CreaHQ).
 */
export function buildReceiptHtml(order: ReceiptOrder, buyerEmail: string | null, options: ReceiptOptions = {}): string {
  const mode = options.platformTaxMode ?? "kleinunternehmer";
  const productsTotal = order.items.reduce(
    (sum, item) => sum + item.unit_price_cents * item.qty,
    0,
  );
  const tipsTotal = order.items.reduce((sum, item) => sum + item.tip_cents, 0);
  const protection = buyerProtectionFeeCents(productsTotal);
  const invoiceNumber = options.invoiceNumber || order.invoice_number || `INV-${new Date(order.created_at).getFullYear()}-${order.id.slice(0, 4).toUpperCase()}`;
  const isSmallAmount = (order.total_cents ?? 0) <= 25_000;
  const rows = order.items
    .map((item) => {
      const license = licenseTypeLabel(item.license_type);
      const key = item.license_key
        ? `<div class="small">Lizenzschlüssel: <span class="mono">${escapeHtml(item.license_key)}</span></div>`
        : "";
      return `<tr>
        <td>
          <strong>${escapeHtml(item.title)}</strong>
          <div class="small">${escapeHtml(license)}${item.qty > 1 ? ` · ${item.qty}×` : ""}</div>
          ${key}
        </td>
        <td class="right">${escapeHtml(formatEuro(item.unit_price_cents * item.qty))}</td>
      </tr>`;
    })
    .join("");

  const summaryRows = [
    `<tr><td>Produkte (nach Rabatt und Guthaben)</td><td class="right">${escapeHtml(formatEuro(productsTotal))}</td></tr>`,
    order.discount_cents > 0
      ? `<tr><td>Rabatt</td><td class="right">−${escapeHtml(formatEuro(order.discount_cents))}</td></tr>`
      : "",
    order.shop_credit_cents > 0
      ? `<tr><td>Shop-Guthaben</td><td class="right">−${escapeHtml(formatEuro(order.shop_credit_cents))}</td></tr>`
      : "",
    order.shipping_cents > 0
      ? `<tr><td>Versand</td><td class="right">${escapeHtml(formatEuro(order.shipping_cents))}</td></tr>`
      : "",
    protection > 0
      ? `<tr><td>CreaHQ Käuferschutz (3,2 % + 0,30 €)</td><td class="right">${escapeHtml(formatEuro(protection))}</td></tr>`
      : "",
    tipsTotal > 0
      ? `<tr><td>Trinkgeld</td><td class="right">${escapeHtml(formatEuro(tipsTotal))}</td></tr>`
      : "",
  ]
    .filter(Boolean)
    .join("");

  const sellerBlock = options.sellerIsBusiness
    ? `<div class="box">
        <div class="small">Anbieter (Teil A – Produktpreis)</div>
        <div>${escapeHtml(options.sellerName ?? "Verkäufer:in")}</div>
        ${options.sellerAddress ? `<div class="small">${escapeHtml(options.sellerAddress)}</div>` : ""}
      </div>`
    : "";

  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8" />
<title>Kaufbeleg ${escapeHtml(invoiceNumber)} — CreaHQ</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #1f2937; margin: 0; padding: 32px; background: #fff; }
  .sheet { max-width: 760px; margin: 0 auto; }
  h1 { font-size: 24px; margin: 0 0 4px; }
  h2 { font-size: 14px; margin: 18px 0 6px; text-transform: uppercase; letter-spacing: .06em; color: #6b7280; }
  .muted { color: #6b7280; font-size: 12px; }
  .small { color: #6b7280; font-size: 11px; margin-top: 2px; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .head { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #111827; padding-bottom: 16px; margin-bottom: 20px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .box { border: 1px solid #e5e7eb; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 9px 0; border-bottom: 1px solid #e5e7eb; vertical-align: top; font-size: 13px; }
  th { font-size: 10px; text-transform: uppercase; letter-spacing: .08em; color: #6b7280; }
  .right { text-align: right; white-space: nowrap; }
  .total td { border-bottom: 0; font-size: 16px; font-weight: 800; padding-top: 14px; }
  .footer { margin-top: 24px; font-size: 11px; color: #6b7280; line-height: 1.6; }
  @media print { body { padding: 0; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="head">
      <div>
        <h1>Kaufbeleg</h1>
        <div class="muted">CreaHQ · Digitale Produkte</div>
      </div>
      <div class="right">
        <div><strong>${escapeHtml(invoiceNumber)}</strong></div>
        <div class="muted">${escapeHtml(new Date(order.created_at).toLocaleDateString("de-DE"))}</div>
        <div class="muted">Bestellung #${escapeHtml(order.id.slice(0, 8))}</div>
      </div>
    </div>
    <div class="grid">
      <div class="box">
        <div class="small">Käufer:in</div>
        <div>${escapeHtml(buyerEmail ?? "Angemeldete:r Käufer:in")}</div>
      </div>
      <div class="box">
        <div class="small">Leistender (Teil B – Käuferschutz)</div>
        <div>${escapeHtml(CREAHQ_COMPANY.name)}</div>
        <div class="small">${escapeHtml(CREAHQ_COMPANY.address)}</div>
      </div>
    </div>
    ${sellerBlock}
    <h2>Teil A – Produktpreis (Verkäufer)</h2>
    <table>
      <thead><tr><th>Produkt</th><th class="right">Betrag</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <h2>Teil B – Käuferschutzgebühr (CreaHQ, 3,2 % + 0,30 €)</h2>
    <table>
      <tbody><tr><td>CreaHQ Käuferschutz</td><td class="right">${escapeHtml(formatEuro(protection))}</td></tr></tbody>
    </table>
    <table style="margin-top: 16px">
      <tbody>
        ${summaryRows}
        <tr class="total"><td>Gesamt</td><td class="right">${escapeHtml(formatEuro(order.total_cents))}</td></tr>
      </tbody>
    </table>
    <div class="footer">
      ${taxBlock(order.total_cents, mode)}<br />
      ${isSmallAmount ? "Kleinbetragsrechnung gem. § 33 UStDV (Gesamtbetrag bis 250 €).<br />" : ""}
      Dieser Kaufbeleg wird elektronisch erstellt und ist ohne Unterschrift gültig.<br />
      Bei Fragen wende dich an ${escapeHtml(CREAHQ_COMPANY.email)}.
    </div>
  </div>
</body>
</html>`;
}

export type MonthlyInvoiceData = {
  invoiceNumber: string;
  year: number;
  month: number;
  sellerName: string | null;
  sellerAddress: string | null;
  commissionCents: number;
  tipFeeCents: number;
  protectionCents: number;
  proSubscriptionCents: number;
  totalCents: number;
  platformTaxMode: PlatformTaxMode;
};

/** Dokument 2: Monats-Provisionsrechnung (MP-YYYY-NNNN), on-the-fly erzeugt. */
export function buildMonthlyInvoiceHtml(invoice: MonthlyInvoiceData): string {
  const monthLabel = new Date(Date.UTC(invoice.year, invoice.month - 1, 1)).toLocaleDateString("de-DE", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const rows = [
    ["Einbehaltene Provisionen", invoice.commissionCents],
    ["Gebühren auf Trinkgeld", invoice.tipFeeCents],
    ["Käuferschutzgebühren", invoice.protectionCents],
    ["CreaHQ Pro Abo", invoice.proSubscriptionCents],
  ];
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8" />
<title>Monats-Provisionsrechnung ${escapeHtml(invoice.invoiceNumber)} — CreaHQ</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #1f2937; margin: 0; padding: 32px; background: #fff; }
  .sheet { max-width: 760px; margin: 0 auto; }
  h1 { font-size: 24px; margin: 0 0 4px; }
  .muted { color: #6b7280; font-size: 12px; }
  .head { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #111827; padding-bottom: 16px; margin-bottom: 20px; }
  .box { border: 1px solid #e5e7eb; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 9px 0; border-bottom: 1px solid #e5e7eb; font-size: 13px; }
  .right { text-align: right; white-space: nowrap; }
  .total td { border-bottom: 0; font-size: 16px; font-weight: 800; padding-top: 14px; }
  .footer { margin-top: 24px; font-size: 11px; color: #6b7280; line-height: 1.6; }
  @media print { body { padding: 0; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="head">
      <div>
        <h1>Monats-Provisionsrechnung</h1>
        <div class="muted">CreaHQ · Leistungszeitraum ${escapeHtml(monthLabel)}</div>
      </div>
      <div class="right">
        <div><strong>${escapeHtml(invoice.invoiceNumber)}</strong></div>
        <div class="muted">Leistungszeitraum ${String(invoice.month).padStart(2, "0")}/${invoice.year}</div>
      </div>
    </div>
    <div class="box">
      <div class="muted">Rechnungsempfänger:in</div>
      <div>${escapeHtml(invoice.sellerName ?? "Creator")}</div>
      ${invoice.sellerAddress ? `<div class="muted">${escapeHtml(invoice.sellerAddress)}</div>` : ""}
    </div>
    <div class="box">
      <div class="muted">Rechnungssteller</div>
      <div>${escapeHtml(CREAHQ_COMPANY.name)}</div>
      <div class="muted">${escapeHtml(CREAHQ_COMPANY.address)} · ${escapeHtml(CREAHQ_COMPANY.email)}</div>
    </div>
    <table>
      <tbody>
        ${rows
          .filter(([, cents]) => (cents as number) > 0)
          .map(
            ([label, cents]) =>
              `<tr><td>${escapeHtml(String(label))}</td><td class="right">${escapeHtml(formatEuro(cents as number))}</td></tr>`,
          )
          .join("")}
        <tr class="total"><td>Gesamt einbehalten</td><td class="right">${escapeHtml(formatEuro(invoice.totalCents))}</td></tr>
      </tbody>
    </table>
    <div class="footer">
      ${taxBlock(invoice.totalCents, invoice.platformTaxMode)}<br />
      Die Beträge wurden im Leistungszeitraum über CreaHQ abgerechnet und on-the-fly erzeugt.
    </div>
  </div>
</body>
</html>`;
}

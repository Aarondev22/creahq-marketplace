import { buyerProtectionFeeCents } from "@/lib/fees";
import { formatEuro } from "@/lib/format";
import { licenseTypeLabel, type LicenseType } from "@/lib/license-pricing";

export type ReceiptOrder = {
  id: string;
  created_at: string;
  status: string;
  total_cents: number;
  shipping_cents: number;
  discount_cents: number;
  shop_credit_cents: number;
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildReceiptHtml(order: ReceiptOrder, buyerEmail: string | null): string {
  const productsTotal = order.items.reduce(
    (sum, item) => sum + item.unit_price_cents * item.qty,
    0,
  );
  const tipsTotal = order.items.reduce((sum, item) => sum + item.tip_cents, 0);
  const protection = buyerProtectionFeeCents(productsTotal);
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
      ? `<tr><td>CreaHQ Käuferschutz</td><td class="right">${escapeHtml(formatEuro(protection))}</td></tr>`
      : "",
    tipsTotal > 0
      ? `<tr><td>Trinkgeld</td><td class="right">${escapeHtml(formatEuro(tipsTotal))}</td></tr>`
      : "",
  ]
    .filter(Boolean)
    .join("");

  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8" />
<title>Kaufbeleg ${escapeHtml(order.id.slice(0, 8))} — CreaHQ</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #1f2937; margin: 0; padding: 32px; background: #fff; }
  .sheet { max-width: 760px; margin: 0 auto; }
  h1 { font-size: 24px; margin: 0 0 4px; }
  .muted { color: #6b7280; font-size: 12px; }
  .small { color: #6b7280; font-size: 11px; margin-top: 2px; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .head { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #111827; padding-bottom: 16px; margin-bottom: 20px; }
  .box { border: 1px solid #e5e7eb; border-radius: 12px; padding: 14px 16px; margin-bottom: 18px; }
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
        <div><strong>Bestellung #${escapeHtml(order.id.slice(0, 8))}</strong></div>
        <div class="muted">${escapeHtml(new Date(order.created_at).toLocaleDateString("de-DE"))}</div>
      </div>
    </div>
    <div class="box">
      <div class="small">Käufer:in</div>
      <div>${escapeHtml(buyerEmail ?? "Angemeldete:r Käufer:in")}</div>
    </div>
    <table>
      <thead><tr><th>Produkt</th><th class="right">Betrag</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <table style="margin-top: 16px">
      <tbody>
        ${summaryRows}
        <tr class="total"><td>Gesamt</td><td class="right">${escapeHtml(formatEuro(order.total_cents))}</td></tr>
      </tbody>
    </table>
    <div class="footer">
      Dieser Kaufbeleg wird elektronisch erstellt und ist ohne Unterschrift gültig.<br />
      Digitale Bereitstellung · Keine MwSt.-Ausweisung gem. § 19 UStG.<br />
      Bei Fragen wende dich an supportcreahq@gmail.com.
    </div>
  </div>
</body>
</html>`;
}

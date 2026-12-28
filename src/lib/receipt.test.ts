import { describe, expect, it } from "vitest";
import { buildMonthlyInvoiceHtml, buildReceiptHtml } from "./receipt";

const order = {
  id: "abcdef12-0000-0000-0000-000000000000",
  created_at: "2026-12-27T10:00:00.000Z",
  status: "paid",
  total_cents: 1230,
  shipping_cents: 0,
  discount_cents: 0,
  shop_credit_cents: 0,
  invoice_number: "INV-2026-0007",
  items: [
    { id: "i1", title: "Paket", qty: 1, unit_price_cents: 1200, license_type: "standard" as const, license_key: null, tip_cents: 0 },
  ],
};

describe("Zwei-Rechnungen-Modell", () => {
  it("Kaufbeleg enthält Nummer, Teil A/B, Käuferschutz 3,2 % + 0,30 € und Kleinbetragshinweis", () => {
    const html = buildReceiptHtml(order, "buyer@example.com", { platformTaxMode: "kleinunternehmer" });
    expect(html).toContain("INV-2026-0007");
    expect(html).toContain("Teil A – Produktpreis");
    expect(html).toContain("Teil B – Käuferschutzgebühr");
    expect(html).toContain("3,2 % + 0,30 €");
    expect(html).toContain("§ 33 UStDV");
    expect(html).toContain("§ 19 UStG");
  });

  it("Monats-Provisionsrechnung enthält Nummer und Leistungszeitraum", () => {
    const html = buildMonthlyInvoiceHtml({
      invoiceNumber: "MP-2026-0003",
      year: 2026,
      month: 12,
      sellerName: "Creator",
      sellerAddress: null,
      commissionCents: 500,
      tipFeeCents: 100,
      protectionCents: 0,
      proSubscriptionCents: 549,
      totalCents: 1149,
      platformTaxMode: "regular",
    });
    expect(html).toContain("MP-2026-0003");
    expect(html).toContain("Leistungszeitraum");
    expect(html).toContain("5,49 €".replace(" ", "\u00a0"));
    expect(html).toContain("MwSt. 19 %");
    expect(html).toContain("Netto:");
    expect(html).toContain("Brutto:");
  });
});

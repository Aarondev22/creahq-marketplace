import { describe, expect, it } from "vitest";
import {
  PRO_MONTHLY_PRICE_CENTS,
  buildElsterSummary,
  formatInvoiceNumber,
  DAC7_REVENUE_THRESHOLD_CENTS,
  DAC7_SALES_THRESHOLD,
  buildCsv,
  dac7Progress,
  estimateTaxCents,
  isDac7Reportable,
  normalizePlatformTaxMode,
  normalizeSellerTaxStatus,
  parseStockInput,
  splitGrossForTax,
  stockPurchaseError,
  stockStatus,
  taxNotice,
  vatLimitProgress,
} from "./tax-rules";

describe("Steuerstatus § 19 UStG", () => {
  it("fällt auf Kleinunternehmer zurück", () => {
    expect(normalizePlatformTaxMode(null)).toBe("kleinunternehmer");
    expect(normalizePlatformTaxMode("regular")).toBe("regular");
    expect(normalizeSellerTaxStatus("business")).toBe("business");
    expect(normalizeSellerTaxStatus("other")).toBeNull();
  });

  it("liefert die richtigen Hinweistexte", () => {
    expect(taxNotice("kleinunternehmer")).toBe("Umsatzsteuerfrei gem. § 19 UStG.");
    expect(taxNotice("regular")).toBe("inkl. 19 % MwSt.");
  });

  it("rechnet MwSt. aus dem Bruttopreis heraus, kein Aufschlag", () => {
    expect(splitGrossForTax(119, "regular")).toEqual({ netCents: 100, vatCents: 19 });
    expect(splitGrossForTax(499, "regular")).toEqual({ netCents: 419, vatCents: 80 });
    expect(splitGrossForTax(499, "kleinunternehmer")).toEqual({ netCents: 499, vatCents: 0 });
    expect(splitGrossForTax(-10, "regular")).toEqual({ netCents: 0, vatCents: 0 });
  });
});

describe("DAC7-Schwellen", () => {
  it("meldet erst über 30 Verkäufe oder über 2.000 €", () => {
    expect(isDac7Reportable(DAC7_SALES_THRESHOLD, 0)).toBe(false);
    expect(isDac7Reportable(DAC7_SALES_THRESHOLD + 1, 0)).toBe(true);
    expect(isDac7Reportable(0, DAC7_REVENUE_THRESHOLD_CENTS)).toBe(false);
    expect(isDac7Reportable(0, DAC7_REVENUE_THRESHOLD_CENTS + 1)).toBe(true);
  });

  it("berechnet Fortschritt für das Verkäufer-Dashboard", () => {
    const progress = dac7Progress(15, 100_000);
    expect(progress.reportable).toBe(false);
    expect(progress.salesPercent).toBe(50);
    expect(progress.revenuePercent).toBe(50);
    expect(progress.missingSales).toBe(15);
    expect(progress.missingRevenueCents).toBe(100_000);
    expect(dac7Progress(31, 0).reportable).toBe(true);
  });
});

describe("Umsatzgrenzen Kleinunternehmer", () => {
  it("zeigt Fortschritt zu 100.000 € und warnt ab 25.000 € Vorjahresgrenze", () => {
    expect(vatLimitProgress(0)).toMatchObject({
      currentYearPercent: 0,
      exceedsPrevYearLimit: false,
      exceedsCurrentYearLimit: false,
    });
    expect(vatLimitProgress(2_500_000).exceedsPrevYearLimit).toBe(false);
    expect(vatLimitProgress(2_500_001).exceedsPrevYearLimit).toBe(true);
    expect(vatLimitProgress(5_000_000).currentYearPercent).toBe(50);
    expect(vatLimitProgress(10_000_001).exceedsCurrentYearLimit).toBe(true);
  });

  it("nutzt im Gründungsjahr 25.000 € und liefert eine Status-Ampel", () => {
    const founding = { foundingYear: 2026, currentYear: 2026 };
    const normal = { foundingYear: 2025, currentYear: 2026 };
    expect(vatLimitProgress(0, founding)).toMatchObject({
      activeLimitCents: 2_500_000,
      isFoundingYear: true,
      status: "ok",
    });
    expect(vatLimitProgress(0, normal)).toMatchObject({
      activeLimitCents: 10_000_000,
      isFoundingYear: false,
    });
    expect(vatLimitProgress(2_000_000, founding).status).toBe("warn");
    expect(vatLimitProgress(2_500_000, founding).status).toBe("exceeded");
    expect(vatLimitProgress(8_000_000, normal).status).toBe("warn");
    expect(vatLimitProgress(10_000_000, normal).status).toBe("exceeded");
  });
});

describe("Steuer-Schätzung", () => {
  it("rechnet MwSt. heraus und zieht Stripe-Worst-Case ab", () => {
    const klein = estimateTaxCents({ revenueCents: 100_000, paymentCount: 10, mode: "kleinunternehmer" });
    expect(klein.vatCents).toBe(0);
    expect(klein.netCents).toBe(100_000);
    expect(klein.stripeFeeCents).toBe(2_900 + 250);
    expect(klein.remainingCents).toBe(100_000 - 3_150);

    const regular = estimateTaxCents({ revenueCents: 119_000, paymentCount: 0, mode: "regular" });
    expect(regular.netCents).toBe(100_000);
    expect(regular.vatCents).toBe(19_000);
    expect(regular.stripeFeeCents).toBe(Math.round(119_000 * 0.029));
    expect(regular.remainingCents).toBe(100_000 - Math.round(119_000 * 0.029));
  });

  it("berechnet Stripe auf dem vollen Zahlbetrag inklusive Verkäuferanteil und zählt Pro-Abos mit", () => {
    const estimate = estimateTaxCents({
      revenueCents: 50_000,
      paymentVolumeCents: 300_000,
      paymentCount: 12,
      mode: "kleinunternehmer",
    });
    expect(estimate.grossCents).toBe(50_000);
    expect(estimate.paymentVolumeCents).toBe(300_000);
    expect(estimate.stripeFeeCents).toBe(Math.round(300_000 * 0.029) + 12 * 25);
    expect(estimate.remainingCents).toBe(50_000 - estimate.stripeFeeCents);
  });
});

describe("Bestand für digitale Produkte", () => {
  it("zeigt passende Status-Texte", () => {
    expect(stockStatus(null)).toMatchObject({ kind: "unlimited", label: "Unbegrenzt", canBuy: true });
    expect(stockStatus(1)).toMatchObject({ kind: "single", label: "Einzelstück", canBuy: true });
    expect(stockStatus(5)).toMatchObject({ kind: "limited", label: "Noch 5 verfügbar", canBuy: true });
    expect(stockStatus(0)).toMatchObject({ kind: "sold_out", label: "Ausverkauft", canBuy: false });
  });

  it("lehnt Käufe bei stock 0 ab", () => {
    expect(stockPurchaseError(null)).toBeNull();
    expect(stockPurchaseError(3)).toBeNull();
    expect(stockPurchaseError(0)).toContain("ausverkauft");
    expect(stockPurchaseError(0, "Fotopaket")).toBe("„Fotopaket“ ist ausverkauft und kann nicht mehr gekauft werden.");
  });

  it("validiert die Stückzahl-Eingabe", () => {
    expect(parseStockInput("")).toEqual({ ok: true, stock: null });
    expect(parseStockInput("1")).toEqual({ ok: true, stock: 1 });
    expect(parseStockInput("10")).toEqual({ ok: true, stock: 10 });
    expect(parseStockInput("0").ok).toBe(false);
    expect(parseStockInput("2,5").ok).toBe(false);
    expect(parseStockInput("-3").ok).toBe(false);
  });
});

describe("Pro-Preis und ELSTER-Übersicht", () => {
  it("Pro kostet glatt 5,49 € brutto", () => {
    expect(PRO_MONTHLY_PRICE_CENTS).toBe(549);
    expect(splitGrossForTax(PRO_MONTHLY_PRICE_CENTS, "regular")).toEqual({ netCents: 461, vatCents: 88 });
  });

  it("formatiert fortlaufende Rechnungsnummern", () => {
    expect(formatInvoiceNumber("INV", 2026, 7)).toBe("INV-2026-0007");
    expect(formatInvoiceNumber("MP", 2026, 12345)).toBe("MP-2026-12345");
  });

  it("berechnet ELSTER-EÜR mit genau drei Summen", () => {
    const summary = buildElsterSummary({
      protectionCents: 1000,
      commissionCents: 5000,
      tipFeeCents: 200,
      proSubscriptionCents: 549,
      stripeEstimateCents: 1500,
    });
    expect(summary.incomeCents).toBe(6749);
    expect(summary.stripeEstimateCents).toBe(1500);
    expect(summary.profitCents).toBe(5249);
  });
});

describe("CSV-Export", () => {
  it("maskiert Sonderzeichen und beginnt mit BOM", () => {
    const csv = buildCsv(["ID", "Käuferland"], [["A1", "DE"], ["A2", 'mit "Zitat";']]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("ID;Käuferland");
    expect(csv).toContain('A2;"mit ""Zitat"";"');
  });
});

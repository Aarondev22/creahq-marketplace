import { describe, expect, it } from "vitest";
import {
  DAC7_REVENUE_THRESHOLD_CENTS,
  DAC7_SALES_THRESHOLD,
  buildCsv,
  dac7Progress,
  estimateTaxOverview,
  isDac7Reportable,
  isPaidProSource,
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

  it("nutzt im Gründungsjahr 25.000 € als aktive Grenze", () => {
    const start = vatLimitProgress(0, { foundingYear: 2026, currentYear: 2026 });
    expect(start).toMatchObject({
      firstYear: true,
      activeLimitCents: 2_500_000,
      currentYearLimitCents: 2_500_000,
      status: "ok",
    });
    expect(vatLimitProgress(1_999_999, { foundingYear: 2026, currentYear: 2026 }).status).toBe("ok");
    expect(vatLimitProgress(2_000_000, { foundingYear: 2026, currentYear: 2026 }).status).toBe("warn");
    const exceeded = vatLimitProgress(2_500_000, { foundingYear: 2026, currentYear: 2026 });
    expect(exceeded.status).toBe("exceeded");
    expect(exceeded.currentYearPercent).toBe(100);
    expect(vatLimitProgress(2_500_001, { foundingYear: 2026, currentYear: 2026 }).status).toBe("exceeded");
  });

  it("wechselt nach dem Gründungsjahr auf 100.000 € und warnt ab 80 %", () => {
    const secondYear = { foundingYear: 2025, currentYear: 2026 };
    expect(vatLimitProgress(7_999_999, secondYear)).toMatchObject({ firstYear: false, activeLimitCents: 10_000_000, status: "ok" });
    expect(vatLimitProgress(8_000_000, secondYear).status).toBe("warn");
    expect(vatLimitProgress(10_000_000, secondYear).status).toBe("exceeded");
  });
});

describe("Steuer-Überblick (Schätzung)", () => {
  it("rechnet MwSt. heraus und zieht Stripe im Worst Case ab", () => {
    expect(estimateTaxOverview(11_900, 10, "regular")).toEqual({
      grossCents: 11_900,
      netCents: 10_000,
      vatCents: 1_900,
      paymentVolumeCents: 11_900,
      stripeWorstCaseCents: 595,
      remainingCents: 9_405,
    });
  });

  it("berechnet Stripe auf den vollen Zahlbetrag inklusive Verkäuferanteil", () => {
    const estimate = estimateTaxOverview(1_000, 3, "regular", { paymentVolumeCents: 30_000 });
    expect(estimate.grossCents).toBe(1_000);
    expect(estimate.netCents).toBe(840);
    expect(estimate.vatCents).toBe(160);
    expect(estimate.paymentVolumeCents).toBe(30_000);
    // 2,9 % von 300,00 € + 3 × 0,25 €
    expect(estimate.stripeWorstCaseCents).toBe(945);
    expect(estimate.remainingCents).toBe(-105);
  });

  it("lässt bei Kleinunternehmern die MwSt. bei 0 und rechnet pauschal Stripe", () => {
    expect(estimateTaxOverview(19_900, 2, "kleinunternehmer")).toEqual({
      grossCents: 19_900,
      netCents: 19_900,
      vatCents: 0,
      paymentVolumeCents: 19_900,
      stripeWorstCaseCents: 627,
      remainingCents: 19_273,
    });
    expect(estimateTaxOverview(0, 5, "regular")).toEqual({
      grossCents: 0,
      netCents: 0,
      vatCents: 0,
      paymentVolumeCents: 0,
      stripeWorstCaseCents: 0,
      remainingCents: 0,
    });
  });
});

describe("Pro-Herkunft", () => {
  it("zählt nur bezahlte Pro-Abos als Umsatz", () => {
    expect(isPaidProSource("paid")).toBe(true);
    expect(isPaidProSource("code")).toBe(false);
    expect(isPaidProSource("admin")).toBe(false);
    expect(isPaidProSource(null)).toBe(false);
    expect(isPaidProSource(undefined)).toBe(false);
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

describe("CSV-Export", () => {
  it("maskiert Sonderzeichen und beginnt mit BOM", () => {
    const csv = buildCsv(["ID", "Käuferland"], [["A1", "DE"], ["A2", 'mit "Zitat";']]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("ID;Käuferland");
    expect(csv).toContain('A2;"mit ""Zitat"";"');
  });
});

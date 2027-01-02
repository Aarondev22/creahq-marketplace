import { describe, expect, it } from "vitest";
import { buyerProtectionFeeCents, calculateOrderBumpSplit, calculateTipSplit, feeCents, feeProgress, feeRate, feeTiers, validateTipCents } from "./fees";

describe("buyerProtectionFeeCents", () => {
  it("does not charge free or invalid subtotals", () => {
    expect(buyerProtectionFeeCents(0)).toBe(0);
    expect(buyerProtectionFeeCents(-1)).toBe(0);
    expect(buyerProtectionFeeCents(Number.NaN)).toBe(0);
  });

  it("charges 3.2 percent plus 30 cents, rounded to whole cents", () => {
    expect(buyerProtectionFeeCents(2000)).toBe(94);
    expect(buyerProtectionFeeCents(1)).toBe(30);
    expect(buyerProtectionFeeCents(100)).toBe(33);
    expect(buyerProtectionFeeCents(2000, true)).toBe(0);
  });
});

describe("Gebührenstaffeln", () => {
  it("senkt Free in fünf Stufen bis auf 10 Prozent", () => {
    expect(feeRate("digital", 0)).toBe(15);
    expect(feeRate("digital", 24)).toBe(15);
    expect(feeRate("digital", 25)).toBe(14);
    expect(feeRate("digital", 100)).toBe(11);
    expect(feeRate("digital", 125)).toBe(10);
    expect(feeRate("digital", 250)).toBe(10);
  });

  it("senkt Pro in fünf Stufen bis auf 5 Prozent", () => {
    expect(feeRate("digital", 0, true)).toBe(10);
    expect(feeRate("digital", 25, true)).toBe(9);
    expect(feeRate("digital", 100, true)).toBe(6);
    expect(feeRate("digital", 125, true)).toBe(5);
    expect(feeRate("digital", 250, true)).toBe(5);
  });

  it("respects the Free and Pro minimum fees", () => {
    expect(feeCents(100)).toBe(60);
    expect(feeCents(100, true)).toBe(50);
  });
});

describe("Gebühren-Leiter", () => {
  it("zeigt sechs Stufen von 15 auf 10 Prozent (Free) und 10 auf 5 Prozent (Pro)", () => {
    expect(feeTiers(false).map((tier) => tier.ratePct)).toEqual([15, 14, 13, 12, 11, 10]);
    expect(feeTiers(true).map((tier) => tier.ratePct)).toEqual([10, 9, 8, 7, 6, 5]);
    expect(feeTiers(false)).toHaveLength(6);
    expect(feeTiers(false)[0]!.minSales).toBe(0);
    expect(feeTiers(false)[5]!.minSales).toBe(125);
  });

  it("zeigt aktuelle Stufe und verbleibende Verkäufe bis zum nächsten Rabatt", () => {
    expect(feeProgress(0)).toMatchObject({ ratePct: 15, salesToNext: 25, nextRatePct: 14 });
    expect(feeProgress(24)).toMatchObject({ ratePct: 15, salesToNext: 1 });
    expect(feeProgress(30)).toMatchObject({ ratePct: 14, salesToNext: 20, nextRatePct: 13 });
    expect(feeProgress(125)).toMatchObject({ ratePct: 10, salesToNext: 0, nextRatePct: null });
    expect(feeProgress(30, true)).toMatchObject({ ratePct: 9, salesToNext: 20, nextRatePct: 8 });
  });
});

describe("calculateTipSplit", () => {
  it("accepts only zero or whole-cent tips of at least two euros", () => {
    expect(validateTipCents(0)).toBeNull();
    expect(validateTipCents(200)).toBeNull();
    expect(validateTipCents(199)).toContain("2,00 €");
    expect(validateTipCents(2.5)).toContain("ganzen Cent");
    expect(validateTipCents(-200)).toContain("ganzen Cent");
  });

  it("is free below the 2 euro minimum", () => {
    expect(calculateTipSplit(199)).toEqual({
      creatorShareCents: 0,
      creahqShareCents: 0,
      buyerProtectionFeeCents: 0,
    });
  });

  it("uses the tiered sale fee for Free without buyer protection fees", () => {
    // 200 Cent bei 15 % + 0,40 € Festanteil = 70 Cent Gebühr
    expect(calculateTipSplit(200)).toEqual({
      creatorShareCents: 130,
      creahqShareCents: 70,
      buyerProtectionFeeCents: 0,
    });
    // 251 Cent bei 15 % + 0,40 € = 78 Cent Gebühr
    expect(calculateTipSplit(251)).toEqual({
      creatorShareCents: 173,
      creahqShareCents: 78,
      buyerProtectionFeeCents: 0,
    });
  });

  it("follows the monthly sales tiers", () => {
    // Stufe 1 (25 Verkäufe): 14 % + 0,40 € = 68 Cent
    expect(calculateTipSplit(200, { salesThisMonth: 25 })).toEqual({
      creatorShareCents: 132,
      creahqShareCents: 68,
      buyerProtectionFeeCents: 0,
    });
    // Stufe 5 (125 Verkäufe): 10 % + 0,40 € = 60 Cent (Mindestgebühr)
    expect(calculateTipSplit(200, { salesThisMonth: 125 })).toEqual({
      creatorShareCents: 140,
      creahqShareCents: 60,
      buyerProtectionFeeCents: 0,
    });
  });

  it("uses Pro rates and the Pro minimum fee", () => {
    // Pro Stufe 0: 10 % + 0,30 € = 50 Cent
    expect(calculateTipSplit(200, { isPro: true })).toEqual({
      creatorShareCents: 150,
      creahqShareCents: 50,
      buyerProtectionFeeCents: 0,
    });
    // Pro Stufe 5: 5 % + 0,30 € = 50 Cent (Mindestgebühr 0,50 € greift)
    expect(calculateTipSplit(200, { isPro: true, salesThisMonth: 125 })).toEqual({
      creatorShareCents: 150,
      creahqShareCents: 50,
      buyerProtectionFeeCents: 0,
    });
    // Pro Stufe 2 (50 Verkäufe): 8 % + 0,30 € = 46 Cent -> Mindestgebühr 50 Cent
    expect(calculateTipSplit(200, { isPro: true, salesThisMonth: 50 }).creahqShareCents).toBe(50);
  });
});

describe("Order-Bump-Aufteilung", () => {
  it("nimmt pauschal 20 Prozent CreaHQ-Anteil", () => {
    expect(calculateOrderBumpSplit(1000)).toEqual({ creatorShareCents: 800, creahqShareCents: 200 });
    expect(calculateOrderBumpSplit(251)).toEqual({ creatorShareCents: 200, creahqShareCents: 51 });
    expect(calculateOrderBumpSplit(0)).toEqual({ creatorShareCents: 0, creahqShareCents: 0 });
  });
});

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

  it("nutzt die gestaffelte Verkaufsgebühr inklusive Festanteil und Mindestgebühr", () => {
    expect(calculateTipSplit(200)).toEqual({
      creatorShareCents: 130,
      creahqShareCents: 70,
      buyerProtectionFeeCents: 0,
    });
    expect(calculateTipSplit(251)).toEqual({
      creatorShareCents: 173,
      creahqShareCents: 78,
      buyerProtectionFeeCents: 0,
    });
    expect(calculateTipSplit(200, { isPro: true })).toEqual({
      creatorShareCents: 150,
      creahqShareCents: 50,
      buyerProtectionFeeCents: 0,
    });
    expect(calculateTipSplit(1000, { isPro: true })).toEqual({
      creatorShareCents: 870,
      creahqShareCents: 130,
      buyerProtectionFeeCents: 0,
    });
  });

  it("sinkt mit den Verkaufsstufen des Verkäufers", () => {
    expect(calculateTipSplit(1000, { salesThisMonth: 25 })).toEqual({
      creatorShareCents: 820,
      creahqShareCents: 180,
      buyerProtectionFeeCents: 0,
    });
    expect(calculateTipSplit(1000, { salesThisMonth: 125 })).toEqual({
      creatorShareCents: 860,
      creahqShareCents: 140,
      buyerProtectionFeeCents: 0,
    });
    expect(calculateTipSplit(1000, { isPro: true, salesThisMonth: 125 })).toEqual({
      creatorShareCents: 920,
      creahqShareCents: 80,
      buyerProtectionFeeCents: 0,
    });
  });
});

describe("Order-Bump-Aufteilung", () => {
  it("nimmt pauschal 20 Prozent CreaHQ-Anteil", () => {
    expect(calculateOrderBumpSplit(1000)).toEqual({ creatorShareCents: 800, creahqShareCents: 200 });
    expect(calculateOrderBumpSplit(251)).toEqual({ creatorShareCents: 200, creahqShareCents: 51 });
    expect(calculateOrderBumpSplit(0)).toEqual({ creatorShareCents: 0, creahqShareCents: 0 });
  });
});

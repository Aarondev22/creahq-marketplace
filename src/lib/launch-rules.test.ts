import { describe, expect, it } from "vitest";
import { validateBuyerPriceCents, validateMonthlyPriceCents, validatePaidPriceCents } from "./launch-rules";

describe("Launch-Preisregeln", () => {
  it("erlaubt kostenlose Downloads", () => {
    expect(validatePaidPriceCents(0)).toBeNull();
  });
  it("erlaubt 1,00 EUR", () => {
    expect(validatePaidPriceCents(100)).toBeNull();
  });
  it("lehnt Beträge zwischen 0,01 und 0,99 EUR ab", () => {
    expect(validatePaidPriceCents(99)).toContain("1,00 €");
  });
  it("validates a buyer-selected price against the listing minimum", () => {
    expect(validateBuyerPriceCents(0, 0)).toBeNull();
    expect(validateBuyerPriceCents(300, 500)).toBeNull();
    expect(validateBuyerPriceCents(300, 299)).toContain("3,00 €");
    expect(validateBuyerPriceCents(0, 1.5)).toContain("gültigen Wunschpreis");
  });
  it("requires monthly subscriptions to cost at least one euro", () => {
    expect(validateMonthlyPriceCents(100)).toBeNull();
    expect(validateMonthlyPriceCents(0)).toContain("1,00 €");
  });
});

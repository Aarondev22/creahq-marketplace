import { describe, expect, it } from "vitest";
import { buyerProtectionFeeCents } from "./fees";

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

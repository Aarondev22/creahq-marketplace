import { describe, expect, it } from "vitest";
import { validatePaidPriceCents } from "./launch-rules";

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
});

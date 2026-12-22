import { describe, expect, it } from "vitest";
import {
  getDailyListingLimit,
  getFileSizeLimitBytes,
  getListingLimit,
  getListingLimitError,
  getTotalFileSizeError,
  sumFileSizes,
} from "./listing-limits";

describe("Upload-Limits (gesamt pro Produkt)", () => {
  it("erlaubt Free-Accounts maximal 75 MB insgesamt", () => {
    expect(getFileSizeLimitBytes(false)).toBe(75 * 1024 * 1024);
  });
  it("erlaubt Pro-Accounts maximal 1 GB insgesamt", () => {
    expect(getFileSizeLimitBytes(true)).toBe(1024 * 1024 * 1024);
  });
  it("summiert Dateigrößen und meldet Überschreitungen", () => {
    const total = sumFileSizes([100 * 1024 * 1024, 50 * 1024 * 1024, null]);
    expect(total).toBe(150 * 1024 * 1024);
    expect(getTotalFileSizeError(75 * 1024 * 1024, false)).toBeNull();
    expect(getTotalFileSizeError(75 * 1024 * 1024 + 1, false)).toContain("75 MB");
    expect(getTotalFileSizeError(1024 * 1024 * 1024, true)).toBeNull();
    expect(getTotalFileSizeError(1024 * 1024 * 1024 + 1, true)).toContain("1 GB");
  });
});

describe("Produkt-Limits", () => {
  it("uses daily upload quotas of 5 for Free and 10 for Pro", () => {
    expect(getDailyListingLimit(false)).toBe(5);
    expect(getDailyListingLimit(true)).toBe(10);
  });

  it("Free startet bei 20 und steigt ab 20 Verkäufen auf 40", () => {
    expect(getListingLimit(false, 0)).toBe(20);
    expect(getListingLimit(false, 19)).toBe(20);
    expect(getListingLimit(false, 20)).toBe(40);
  });
  it("Pro startet bei 50 und steigt ab 20 Verkäufen auf 70", () => {
    expect(getListingLimit(true, 0)).toBe(50);
    expect(getListingLimit(true, 19)).toBe(50);
    expect(getListingLimit(true, 20)).toBe(70);
  });
  it("meldet das Limit erst, wenn aktive Listings das Limit erreichen", () => {
    expect(getListingLimitError(19, 20)).toBeNull();
    expect(getListingLimitError(20, 20)).toBe(
      "Produktlimit erreicht (20/20). Schließe 20 Verkäufe ab für ein Upgrade oder wechsle zu Pro!",
    );
  });
});

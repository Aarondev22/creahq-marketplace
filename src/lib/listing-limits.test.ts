import { describe, expect, it } from "vitest";
import {
  formatStorageUsage,
  getDailyListingLimit,
  getListingLimit,
  getListingLimitError,
  getRemainingStorageBytes,
  getStorageQuotaBytes,
  getStorageQuotaError,
  getTotalFileSizeError,
  sumFileSizes,
} from "./listing-limits";

describe("Speicher-Gesamtkontingent pro Konto", () => {
  it("erlaubt Free-Accounts 1,5 GB gesamt", () => {
    expect(getStorageQuotaBytes(false)).toBe(Math.round(1.5 * 1024 * 1024 * 1024));
  });
  it("erlaubt Pro-Accounts 20 GB gesamt", () => {
    expect(getStorageQuotaBytes(true)).toBe(20 * 1024 * 1024 * 1024);
  });
  it("summiert Dateigrößen und meldet Überschreitungen des Kontos", () => {
    const total = sumFileSizes([100 * 1024 * 1024, 50 * 1024 * 1024, null]);
    expect(total).toBe(150 * 1024 * 1024);
    const quota = Math.round(1.5 * 1024 * 1024 * 1024);
    expect(getStorageQuotaError(0, quota, false)).toBeNull();
    expect(getStorageQuotaError(0, quota + 1, false)).toContain("1,5 GB");
    expect(getTotalFileSizeError(20 * 1024 * 1024 * 1024, true)).toBeNull();
    expect(getTotalFileSizeError(20 * 1024 * 1024 * 1024 + 1, true)).toContain("20 GB");
  });
  it("zieht den bereits genutzten Speicher ab", () => {
    const used = 1024 * 1024 * 1024;
    expect(getRemainingStorageBytes(used, false)).toBe(Math.round(0.5 * 1024 * 1024 * 1024));
    expect(getStorageQuotaError(used, 300 * 1024 * 1024, false)).toBeNull();
    expect(getStorageQuotaError(used, 600 * 1024 * 1024, false)).not.toBeNull();
  });
  it("formatiert den Verbrauch verständlich", () => {
    expect(formatStorageUsage(142 * 1024 * 1024, false)).toBe("142 MB von 1,5 GB genutzt");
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

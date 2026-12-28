import { describe, expect, it } from "vitest";
import {
  STORAGE_ADDON_MAX_STEPS,
  STORAGE_ADDON_PRICE_CENTS_PER_STEP,
  STORAGE_ADDON_STEP_BYTES,
  STORAGE_ADDON_STEP_GB,
  formatStorageUsage,
  getDailyListingLimit,
  getEffectiveStorageQuotaBytes,
  getListingLimit,
  getListingLimitError,
  getRemainingStorageBytes,
  getStorageAddonMonthlyCents,
  getStorageQuotaBytes,
  getStorageQuotaError,
  getStorageQuotaLabel,
  getTotalFileSizeError,
  normalizeStorageAddonSteps,
  selectListingsToPauseForStorageLimit,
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

describe("Pro-Speicher-Add-on", () => {
  it("nutzt 20-GB-Schritte für 1,00 € pro Monat", () => {
    expect(STORAGE_ADDON_STEP_GB).toBe(20);
    expect(STORAGE_ADDON_STEP_BYTES).toBe(20 * 1024 * 1024 * 1024);
    expect(STORAGE_ADDON_PRICE_CENTS_PER_STEP).toBe(100);
    expect(STORAGE_ADDON_MAX_STEPS).toBeGreaterThanOrEqual(4);
  });

  it("zählt Zusatzschritte nur bei aktivem Pro", () => {
    expect(getEffectiveStorageQuotaBytes(false, 3)).toBe(Math.round(1.5 * 1024 * 1024 * 1024));
    expect(getEffectiveStorageQuotaBytes(true, 0)).toBe(20 * 1024 * 1024 * 1024);
    expect(getEffectiveStorageQuotaBytes(true, 1)).toBe(40 * 1024 * 1024 * 1024);
    expect(getEffectiveStorageQuotaBytes(true, 4)).toBe(100 * 1024 * 1024 * 1024);
    expect(getStorageQuotaLabel(true, 3)).toBe("80 GB");
    expect(getStorageQuotaLabel(false, 3)).toBe("1,5 GB");
    expect(getStorageQuotaBytes(true, 2)).toBe(60 * 1024 * 1024 * 1024);
  });

  it("rundet und begrenzt Schritte und berechnet den Monatspreis", () => {
    expect(normalizeStorageAddonSteps(-5)).toBe(0);
    expect(normalizeStorageAddonSteps(2.9)).toBe(2);
    expect(normalizeStorageAddonSteps(999)).toBe(STORAGE_ADDON_MAX_STEPS);
    expect(getStorageAddonMonthlyCents(3)).toBe(300);
    expect(getStorageAddonMonthlyCents(3, false)).toBe(0);
    expect(getStorageQuotaError(0, 25 * 1024 * 1024 * 1024, true, 0)).not.toBeNull();
    expect(getStorageQuotaError(0, 25 * 1024 * 1024 * 1024, true, 1)).toBeNull();
  });
});

describe("selectListingsToPauseForStorageLimit", () => {
  const GB = 1024 * 1024 * 1024;
  const listings = [
    { id: "a", fileBytes: 4 * GB, createdAt: "2026-01-01T00:00:00.000Z" },
    { id: "b", fileBytes: 7 * GB, createdAt: "2026-02-01T00:00:00.000Z" },
    { id: "c", fileBytes: 7 * GB, createdAt: "2026-03-01T00:00:00.000Z" },
    { id: "d", fileBytes: 5 * GB, createdAt: "2026-04-01T00:00:00.000Z" },
  ];

  it("pausiert nichts, wenn das Kontingent passt", () => {
    expect(selectListingsToPauseForStorageLimit({ listings, isPro: true, extraStorageSteps: 1 })).toEqual([]);
  });

  it("pausiert größte zuerst und danach neueste zuerst, deterministisch", () => {
    // Pro-Kontingent 20 GB: 23 GB belegt -> größtes 7-GB-Produkt (neuestes zuerst) pausieren, danach 16 GB übrig.
    expect(selectListingsToPauseForStorageLimit({ listings, isPro: true })).toEqual(["c"]);
    expect(selectListingsToPauseForStorageLimit({ listings: [...listings].reverse(), isPro: true })).toEqual(["c"]);
    // Free-Kontingent 1,5 GB: alle vier Produkte müssen pausiert werden.
    expect(selectListingsToPauseForStorageLimit({ listings, isPro: false })).toEqual(["c", "b", "d", "a"]);
  });

  it("überspringt inaktive Produkte und berücksichtigt Add-on-Schritte nur bei Pro", () => {
    const mixed = listings.map((l) => (l.id === "c" ? { ...l, isActive: false } : l));
    expect(selectListingsToPauseForStorageLimit({ listings: mixed, isPro: false })).toEqual(["b", "d", "a"]);
    expect(selectListingsToPauseForStorageLimit({ listings: mixed, isPro: true })).toEqual([]);
    const withSteps = [{ id: "x", fileBytes: 35 * GB, createdAt: "2026-01-01T00:00:00.000Z" }];
    expect(selectListingsToPauseForStorageLimit({ listings: withSteps, isPro: false, extraStorageSteps: 5 })).toEqual(["x"]);
    expect(selectListingsToPauseForStorageLimit({ listings: withSteps, isPro: true, extraStorageSteps: 0 })).toEqual(["x"]);
    expect(selectListingsToPauseForStorageLimit({ listings: withSteps, isPro: true, extraStorageSteps: 1 })).toEqual([]);
  });
});

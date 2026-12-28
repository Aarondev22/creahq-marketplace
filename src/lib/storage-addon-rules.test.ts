import { describe, expect, it } from "vitest";
import {
  addonStepsFromStripe,
  canUseStorageAddon,
  storageAddonEntitlement,
} from "@/lib/storage-addon-rules";

describe("storage-addon-rules", () => {
  it("liest Schritte aus Metadaten und Menge", () => {
    expect(addonStepsFromStripe({ metadata: { addon_steps: "3" }, quantity: 1 })).toBe(3);
    expect(addonStepsFromStripe({ metadata: {}, quantity: 5 })).toBe(5);
    expect(addonStepsFromStripe({ metadata: null, quantity: 99 })).toBe(20);
    expect(addonStepsFromStripe({ metadata: { addon_steps: "-4" } })).toBe(0);
  });

  it("zählt Schritte nur bei aktivem oder testendem Abo", () => {
    expect(
      storageAddonEntitlement({ status: "active", requestedSteps: 2, pricePerStepCents: 100, currency: "eur" }),
    ).toEqual({ entitledSteps: 2, shouldPauseOverQuota: false });
    expect(
      storageAddonEntitlement({ status: "trialing", requestedSteps: 1, pricePerStepCents: 100, currency: "eur" }),
    ).toEqual({ entitledSteps: 1, shouldPauseOverQuota: false });
  });

  it("pausiert bei Nichtzahlung, Kündigung oder ungültigem Preis", () => {
    for (const status of ["past_due", "unpaid", "canceled", "incomplete", "paused", "incomplete_expired"]) {
      expect(storageAddonEntitlement({ status, requestedSteps: 3, pricePerStepCents: 100, currency: "eur" })).toEqual({
        entitledSteps: 0,
        shouldPauseOverQuota: true,
      });
    }
    expect(
      storageAddonEntitlement({ status: "active", requestedSteps: 1, pricePerStepCents: 200, currency: "eur" }),
    ).toEqual({ entitledSteps: 0, shouldPauseOverQuota: true });
    expect(
      storageAddonEntitlement({ status: "active", requestedSteps: 1, pricePerStepCents: 100, currency: "usd" }),
    ).toEqual({ entitledSteps: 0, shouldPauseOverQuota: true });
  });

  it("erlaubt das Add-on nur mit aktivem Pro", () => {
    expect(canUseStorageAddon(true)).toBe(true);
    expect(canUseStorageAddon(false)).toBe(false);
  });
});

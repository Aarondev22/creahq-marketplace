import { describe, expect, it } from "vitest";
import {
  addonStepsFromStripe,
  canUseStorageAddon,
  isStripeSubscriptionEnded,
  planStorageAddonChange,
  storageAddonEntitlement,
  storageAddonPaymentFailedPatch,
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

  it("entzieht Schritte bei fehlgeschlagener Zahlung und stellt sie nach Zahlung wieder her", () => {
    expect(storageAddonPaymentFailedPatch()).toEqual({
      extra_storage_steps: 0,
      storage_addon_status: "past_due",
    });
    const failed = storageAddonEntitlement({
      status: storageAddonPaymentFailedPatch().storage_addon_status,
      requestedSteps: 3,
      pricePerStepCents: 100,
      currency: "eur",
    });
    expect(failed).toEqual({ entitledSteps: 0, shouldPauseOverQuota: true });

    // invoice.paid mit aktivem Abo stellt die gewünschten Schritte wieder her.
    const restored = storageAddonEntitlement({
      status: "active",
      requestedSteps: 3,
      pricePerStepCents: 100,
      currency: "eur",
    });
    expect(restored).toEqual({ entitledSteps: 3, shouldPauseOverQuota: false });
  });
});

describe("planStorageAddonChange", () => {
  const base = {
    currentSteps: 2,
    subscriptionId: "sub_1",
    subscriptionStatus: "active",
    hasStripeSecret: true,
  } as const;

  it("ändert die Menge im laufenden Abo statt einen zweiten Checkout zu starten", () => {
    expect(planStorageAddonChange({ ...base, requestedSteps: 5 })).toEqual({
      action: "update",
      subscriptionId: "sub_1",
      steps: 5,
    });
    expect(planStorageAddonChange({ ...base, requestedSteps: 2 })).toEqual({ action: "noop", steps: 2 });
  });

  it("startet nie einen Checkout, wenn das laufende Abo nicht geprüft werden konnte", () => {
    const plan = planStorageAddonChange({ ...base, requestedSteps: 4, subscriptionLookupFailed: true });
    expect(plan.action).toBe("blocked");
    const noSecret = planStorageAddonChange({ ...base, requestedSteps: 4, hasStripeSecret: false });
    expect(noSecret.action).toBe("blocked");
  });

  it("blockiert einen zweiten Checkout bei offenem Bezahlvorgang", () => {
    const plan = planStorageAddonChange({
      requestedSteps: 1,
      currentSteps: 0,
      subscriptionId: null,
      subscriptionStatus: "pending",
      hasStripeSecret: true,
      pendingCheckout: true,
    });
    expect(plan.action).toBe("blocked");
  });

  it("erlaubt einen neuen Checkout nur ohne laufendes oder nach beendetem Abo", () => {
    expect(
      planStorageAddonChange({
        requestedSteps: 2,
        currentSteps: 0,
        subscriptionId: null,
        subscriptionStatus: "canceled",
        hasStripeSecret: true,
      }),
    ).toEqual({ action: "checkout", steps: 2 });
    expect(
      planStorageAddonChange({ ...base, subscriptionStatus: "canceled", requestedSteps: 2 }),
    ).toEqual({ action: "checkout", steps: 2 });
    expect(isStripeSubscriptionEnded("incomplete_expired")).toBe(true);
    expect(isStripeSubscriptionEnded("past_due")).toBe(false);
  });

  it("kündigt ein laufendes Abo bei 0 Schritten und blockiert bei Prüffehler", () => {
    expect(planStorageAddonChange({ ...base, requestedSteps: 0 })).toEqual({
      action: "cancel",
      subscriptionId: "sub_1",
    });
    expect(
      planStorageAddonChange({ ...base, requestedSteps: 0, subscriptionLookupFailed: true }).action,
    ).toBe("blocked");
    expect(
      planStorageAddonChange({ ...base, requestedSteps: 0, hasStripeSecret: false }).action,
    ).toBe("blocked");
  });
});

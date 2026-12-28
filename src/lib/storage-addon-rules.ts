import { normalizeStorageAddonSteps } from "@/lib/listing-limits";

/**
 * Reine Regeln für das Pro-Speicher-Add-on: Zahlung, Kündigung und Nichtzahlung.
 * Browser- und server-sicher, ohne Stripe-Import und ohne Netzwerk.
 */

export const STORAGE_ADDON_ACTIVE_STATUSES = ["active", "trialing"] as const;
export const STORAGE_ADDON_ENDED_STATUSES = ["canceled", "incomplete_expired"] as const;

/** True, wenn das Stripe-Abo beendet ist und kein laufendes Abo mehr besteht. */
export function isStripeSubscriptionEnded(status: string | null | undefined): boolean {
  return (STORAGE_ADDON_ENDED_STATUSES as readonly string[]).includes(String(status ?? "").toLowerCase());
}

export type StorageAddonEntitlement = {
  /** Add-on-Schritte, die aktuell bezahlt und damit wirksam sind. */
  entitledSteps: number;
  /** True, wenn nach diesem Status die bezahlten Schritte nicht mehr zählen. */
  shouldPauseOverQuota: boolean;
};

/** Liest die gewünschten Schritte aus Stripe-Metadaten oder der Abo-Menge. */
export function addonStepsFromStripe(input: {
  metadata?: Record<string, string> | null;
  quantity?: number | null;
}): number {
  const raw = input.metadata?.addon_steps;
  if (raw !== undefined && raw !== null && String(raw) !== "") {
    return normalizeStorageAddonSteps(raw);
  }
  return normalizeStorageAddonSteps(input.quantity ?? 0);
}

/**
 * Bezahlte Add-on-Schritte: Nur aktive oder testende Abos mit positivem Betrag zählen.
 * Bei Kündigung, Nichtzahlung (past_due/unpaid) oder offenem Checkout werden die
 * Schritte auf 0 gesetzt und Produkte über dem dann gültigen Kontingent pausiert.
 */
export function storageAddonEntitlement(input: {
  status: string | null | undefined;
  requestedSteps: number;
  pricePerStepCents?: number;
  currency?: string | null;
}): StorageAddonEntitlement {
  const status = String(input.status ?? "").toLowerCase();
  const active = (STORAGE_ADDON_ACTIVE_STATUSES as readonly string[]).includes(status);
  const requested = normalizeStorageAddonSteps(input.requestedSteps);
  if (!active || requested <= 0) {
    return { entitledSteps: 0, shouldPauseOverQuota: true };
  }
  if (input.currency && input.currency.toLowerCase() !== "eur") {
    return { entitledSteps: 0, shouldPauseOverQuota: true };
  }
  if (
    typeof input.pricePerStepCents === "number" &&
    input.pricePerStepCents !== 100
  ) {
    return { entitledSteps: 0, shouldPauseOverQuota: true };
  }
  return { entitledSteps: requested, shouldPauseOverQuota: false };
}

/** Add-on-Schritte dürfen nur mit aktivem Pro gekauft oder gehalten werden. */
export function canUseStorageAddon(isPro: boolean): boolean {
  return isPro === true;
}

/**
 * Wählt den nächsten Schritt für eine Add-on-Änderung.
 * Ein laufendes Abo wird immer per Mengenänderung aktualisiert und nie durch einen
 * zweiten Checkout ersetzt. Nur wenn kein Abo (mehr) läuft, wird ein Checkout gestartet.
 */
export type StorageAddonChangePlan =
  | { action: "noop"; steps: number }
  | { action: "cancel"; subscriptionId: string | null }
  | { action: "update"; subscriptionId: string; steps: number }
  | { action: "checkout"; steps: number }
  | { action: "blocked"; message: string };

export function planStorageAddonChange(input: {
  requestedSteps: number;
  currentSteps: number;
  subscriptionId: string | null;
  /** Live-Status aus Stripe, falls die Abfrage geklappt hat, sonst gespeicherter Status. */
  subscriptionStatus: string | null;
  subscriptionLookupFailed?: boolean;
  hasStripeSecret: boolean;
  /** Ein früherer Checkout ist noch offen (status = pending). */
  pendingCheckout?: boolean;
}): StorageAddonChangePlan {
  const requested = normalizeStorageAddonSteps(input.requestedSteps);
  const current = normalizeStorageAddonSteps(input.currentSteps);
  const subscriptionId = input.subscriptionId;

  if (requested === 0) {
    if (!subscriptionId) return { action: "cancel", subscriptionId: null };
    if (!input.hasStripeSecret) {
      return {
        action: "blocked",
        message: "Zahlungen sind wegen Wartungsarbeiten vorübergehend nicht verfügbar.",
      };
    }
    if (input.subscriptionLookupFailed) {
      return {
        action: "blocked",
        message: "Das Speicher-Add-on konnte bei Stripe nicht geprüft werden. Bitte versuche es erneut.",
      };
    }
    return { action: "cancel", subscriptionId };
  }

  if (subscriptionId) {
    if (!input.hasStripeSecret) {
      return {
        action: "blocked",
        message: "Zahlungen sind wegen Wartungsarbeiten vorübergehend nicht verfügbar.",
      };
    }
    if (input.subscriptionLookupFailed) {
      return {
        action: "blocked",
        message: "Das Speicher-Add-on konnte bei Stripe nicht geprüft werden. Bitte versuche es erneut.",
      };
    }
    if (!isStripeSubscriptionEnded(input.subscriptionStatus)) {
      return requested === current
        ? { action: "noop", steps: current }
        : { action: "update", subscriptionId, steps: requested };
    }
    // Beendetes Abo: ein neuer Checkout ist zulässig.
  }

  if (input.pendingCheckout) {
    return {
      action: "blocked",
      message:
        "Für das Speicher-Add-on ist bereits ein Bezahlvorgang offen. Schließe ihn ab oder warte, bis er abgelaufen ist.",
    };
  }
  if (!input.hasStripeSecret) {
    return {
      action: "blocked",
      message: "Zahlungen sind wegen Wartungsarbeiten vorübergehend nicht verfügbar.",
    };
  }
  return { action: "checkout", steps: requested };
}

/** Profilwerte bei fehlgeschlagener Add-on-Zahlung: Schritte entziehen und pausieren. */
export function storageAddonPaymentFailedPatch(): {
  extra_storage_steps: 0;
  storage_addon_status: "past_due";
} {
  return { extra_storage_steps: 0, storage_addon_status: "past_due" };
}

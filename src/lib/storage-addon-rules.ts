import { normalizeStorageAddonSteps } from "@/lib/listing-limits";

/**
 * Reine Regeln für das Pro-Speicher-Add-on: Zahlung, Kündigung und Nichtzahlung.
 * Browser- und server-sicher, ohne Stripe-Import und ohne Netzwerk.
 */

export const STORAGE_ADDON_ACTIVE_STATUSES = ["active", "trialing"] as const;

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

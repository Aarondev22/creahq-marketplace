export type LicenseType = "standard" | "commercial";

export const STANDARD_LICENSE_LABEL = "Standard (Private Nutzung)";
export const COMMERCIAL_LICENSE_LABEL = "Gewerblich / Kundenprojekte";

export function normalizeLicenseType(value: unknown): LicenseType {
  return value === "commercial" ? "commercial" : "standard";
}

export function licenseTypeLabel(value: unknown): string {
  return normalizeLicenseType(value) === "commercial"
    ? "Gewerbliche Lizenz"
    : "Standard-Lizenz (Private Nutzung)";
}

export function commercialSurchargeCents(
  hasCommercialLicense: boolean | null | undefined,
  commercialPriceCents: number | null | undefined,
): number {
  if (!hasCommercialLicense) return 0;
  const value = Number(commercialPriceCents);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}

/** Preis einer Lizenzstufe. `null`, wenn die gewerbliche Lizenz nicht angeboten wird. */
export function priceForLicense(input: {
  basePriceCents: number;
  licenseType: unknown;
  hasCommercialLicense: boolean | null | undefined;
  commercialPriceCents: number | null | undefined;
}): number | null {
  const base = Number.isFinite(input.basePriceCents) ? Math.max(0, Math.round(input.basePriceCents)) : 0;
  if (normalizeLicenseType(input.licenseType) === "standard") return base;
  if (!input.hasCommercialLicense) return null;
  return base + commercialSurchargeCents(true, input.commercialPriceCents);
}

export function validateCommercialLicenseInput(hasCommercialLicense: boolean, surchargeCents: number): string | null {
  if (!hasCommercialLicense) return null;
  if (!Number.isSafeInteger(surchargeCents)) return "Bitte einen gültigen Aufpreis angeben.";
  if (surchargeCents < 100) return "Der Aufpreis für die gewerbliche Lizenz muss mindestens 1,00 € betragen.";
  if (surchargeCents > 1_000_000) return "Der Aufpreis für die gewerbliche Lizenz ist zu hoch.";
  return null;
}

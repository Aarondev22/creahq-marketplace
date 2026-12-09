export const MIN_PAID_PRICE_CENTS = 100;

export function validatePaidPriceCents(priceCents: number): string | null {
  if (!Number.isSafeInteger(priceCents)) return "Bitte einen gültigen Preis angeben.";
  if (priceCents !== 0 && priceCents < MIN_PAID_PRICE_CENTS) {
    return "Der Mindestpreis für kostenpflichtige Produkte beträgt 1,00 € (oder 0,00 € für Gratis-Downloads).";
  }
  return null;
}

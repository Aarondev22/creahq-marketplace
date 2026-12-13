export const MIN_PAID_PRICE_CENTS = 100;

export function validatePaidPriceCents(priceCents: number): string | null {
  if (!Number.isSafeInteger(priceCents)) return "Bitte einen gültigen Preis angeben.";
  if (priceCents !== 0 && priceCents < MIN_PAID_PRICE_CENTS) {
    return "Der Mindestpreis für kostenpflichtige Produkte beträgt 1,00 € (oder 0,00 € für Gratis-Downloads).";
  }
  return null;
}

export function validateBuyerPriceCents(minimumPriceCents: number, buyerPriceCents: number): string | null {
  if (!Number.isSafeInteger(minimumPriceCents) || minimumPriceCents < 0) {
    return "Der Mindestpreis dieses Produkts ist ungültig.";
  }
  if (!Number.isSafeInteger(buyerPriceCents) || buyerPriceCents < 0) {
    return "Bitte einen gültigen Wunschpreis angeben.";
  }
  if (buyerPriceCents < minimumPriceCents) {
    return `Der Wunschpreis muss mindestens ${(minimumPriceCents / 100).toFixed(2).replace(".", ",")} € betragen.`;
  }
  return null;
}

export function validateMonthlyPriceCents(priceCents: number): string | null {
  if (!Number.isSafeInteger(priceCents) || priceCents < MIN_PAID_PRICE_CENTS) {
    return "Ein Monatsabo muss mindestens 1,00 € pro Monat kosten.";
  }
  return null;
}

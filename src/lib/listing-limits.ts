export const FREE_FILE_LIMIT_BYTES = 100 * 1024 * 1024;
export const PRO_FILE_LIMIT_BYTES = 1024 * 1024 * 1024;

export const SALES_FOR_LISTING_UPGRADE = 20;
export const FREE_LISTING_LIMIT = 20;
export const FREE_LISTING_LIMIT_UPGRADED = 40;
export const PRO_LISTING_LIMIT = 50;
export const PRO_LISTING_LIMIT_UPGRADED = 70;
export const FREE_DAILY_LISTING_LIMIT = 5;
export const PRO_DAILY_LISTING_LIMIT = 10;

export function getDailyListingLimit(isPro: boolean): number {
  return isPro ? PRO_DAILY_LISTING_LIMIT : FREE_DAILY_LISTING_LIMIT;
}

export function getFileSizeLimitBytes(isPro: boolean): number {
  return isPro ? PRO_FILE_LIMIT_BYTES : FREE_FILE_LIMIT_BYTES;
}

export function getFileSizeLimitMessage(isPro: boolean): string {
  return isPro ? "Pro-Dateien dürfen maximal 1 GB groß sein." : "Kostenlose Accounts dürfen Dateien bis 100 MB hochladen.";
}

export function getListingLimit(isPro: boolean, completedSales: number): number {
  const upgraded = Math.max(0, Number(completedSales) || 0) >= SALES_FOR_LISTING_UPGRADE;
  if (isPro) return upgraded ? PRO_LISTING_LIMIT_UPGRADED : PRO_LISTING_LIMIT;
  return upgraded ? FREE_LISTING_LIMIT_UPGRADED : FREE_LISTING_LIMIT;
}

export function getListingLimitError(activeListings: number, limit: number): string | null {
  if (activeListings < limit) return null;
  return `Produktlimit erreicht (${activeListings}/${limit}). Schließe ${SALES_FOR_LISTING_UPGRADE} Verkäufe ab für ein Upgrade oder wechsle zu Pro!`;
}

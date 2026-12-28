/** Speicher-Gesamtkontingent pro Creator-Konto (alle Produktdateien zusammen). */
export const FREE_STORAGE_QUOTA_BYTES = Math.round(1.5 * 1024 * 1024 * 1024);
export const PRO_STORAGE_QUOTA_BYTES = 20 * 1024 * 1024 * 1024;

/** Frühere Namen bleiben als Aliase erhalten (Kontingent statt pro Produkt). */
export const FREE_FILE_LIMIT_BYTES = FREE_STORAGE_QUOTA_BYTES;
export const PRO_FILE_LIMIT_BYTES = PRO_STORAGE_QUOTA_BYTES;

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

/** Gesamtes Speicherkontingent des Kontos in Bytes. */
export function getStorageQuotaBytes(isPro: boolean): number {
  return isPro ? PRO_STORAGE_QUOTA_BYTES : FREE_STORAGE_QUOTA_BYTES;
}

export function getStorageQuotaLabel(isPro: boolean): string {
  return isPro ? "20 GB" : "1,5 GB";
}

export function getStorageQuotaMessage(isPro: boolean): string {
  return isPro
    ? "Dein Pro-Speicherkontingent von 20 GB ist ausgeschöpft. Lösche Dateien oder Produkte, um neuen Speicher freizugeben."
    : "Dein kostenloses Speicherkontingent von 1,5 GB ist ausgeschöpft. Lösche Dateien oder Produkte oder wechsle zu Pro (20 GB).";
}

/** Kompatible Aliase für bestehende Aufrufer. */
export function getFileSizeLimitBytes(isPro: boolean): number {
  return getStorageQuotaBytes(isPro);
}

export function getFileSizeLimitLabel(isPro: boolean): string {
  return getStorageQuotaLabel(isPro);
}

export function getFileSizeLimitMessage(isPro: boolean): string {
  return getStorageQuotaMessage(isPro);
}

export function sumFileSizes(sizes: readonly (number | null | undefined)[]): number {
  return sizes.reduce<number>((total, size) => total + Math.max(0, Number(size) || 0), 0);
}

export function getRemainingStorageBytes(usedBytes: number, isPro: boolean): number {
  const used = Math.max(0, Number(usedBytes) || 0);
  return Math.max(0, getStorageQuotaBytes(isPro) - used);
}

/** Prüft, ob nach dem Hinzufügen von `addBytes` das Kontingent überschritten wird. */
export function getStorageQuotaError(usedBytes: number, addBytes: number, isPro: boolean): string | null {
  const used = Math.max(0, Number(usedBytes) || 0);
  const add = Math.max(0, Number(addBytes) || 0);
  if (used + add <= getStorageQuotaBytes(isPro)) return null;
  const remaining = getRemainingStorageBytes(used, isPro);
  return `${getStorageQuotaMessage(isPro)} (${formatStorageUsage(used, isPro)}, verbleibend ${formatStorageAmount(remaining)}).`;
}

/** Kompatibler Alias: `totalBytes` ist das gesamte Konto-Kontingent. */
export function getTotalFileSizeError(totalBytes: number, isPro: boolean): string | null {
  return getStorageQuotaError(0, totalBytes, isPro);
}

export function formatStorageAmount(bytes: number): string {
  const value = Math.max(0, Number(bytes) || 0);
  if (value >= 1024 * 1024 * 1024) {
    const gb = value / (1024 * 1024 * 1024);
    return `${gb.toLocaleString("de-DE", { maximumFractionDigits: 2 })} GB`;
  }
  if (value >= 1024 * 1024) {
    return `${Math.round(value / (1024 * 1024)).toLocaleString("de-DE")} MB`;
  }
  return `${Math.max(1, Math.round(value / 1024)).toLocaleString("de-DE")} KB`;
}

/** z. B. "142 MB von 1,5 GB genutzt". */
export function formatStorageUsage(usedBytes: number, isPro: boolean): string {
  return `${formatStorageAmount(usedBytes)} von ${getStorageQuotaLabel(isPro)} genutzt`;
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

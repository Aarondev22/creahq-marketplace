/** Speicher-Gesamtkontingent pro Creator-Konto (alle Produktdateien zusammen). */
export const FREE_STORAGE_QUOTA_BYTES = Math.round(1.5 * 1024 * 1024 * 1024);
export const PRO_STORAGE_QUOTA_BYTES = 20 * 1024 * 1024 * 1024;

/** Frühere Namen bleiben als Aliase erhalten (Kontingent statt pro Produkt). */
export const FREE_FILE_LIMIT_BYTES = FREE_STORAGE_QUOTA_BYTES;
export const PRO_FILE_LIMIT_BYTES = PRO_STORAGE_QUOTA_BYTES;

/** Pro-Speicher-Add-on: +20 GB pro Schritt für 1,00 €/Monat, nur mit aktivem Pro. */
export const STORAGE_ADDON_STEP_GB = 20;
export const STORAGE_ADDON_STEP_BYTES = 20 * 1024 * 1024 * 1024;
export const STORAGE_ADDON_PRICE_CENTS_PER_STEP = 100;
export const STORAGE_ADDON_MAX_STEPS = 20;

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

/** Begrenzt Add-on-Schritte auf ganze Zahlen zwischen 0 und STORAGE_ADDON_MAX_STEPS. */
export function normalizeStorageAddonSteps(steps: unknown): number {
  const value = Math.floor(Number(steps) || 0);
  return Math.min(STORAGE_ADDON_MAX_STEPS, Math.max(0, value));
}

/** Monatspreis des Speicher-Add-ons in Cent. Free-Zusatzschritte kosten nichts und zählen nicht. */
export function getStorageAddonMonthlyCents(extraStorageSteps: number, isPro = true): number {
  if (!isPro) return 0;
  return normalizeStorageAddonSteps(extraStorageSteps) * STORAGE_ADDON_PRICE_CENTS_PER_STEP;
}

/** Effektives Speicherkontingent in Bytes. Ohne aktives Pro zählen Add-on-Schritte nicht. */
export function getEffectiveStorageQuotaBytes(isPro: boolean, extraStorageSteps = 0): number {
  if (!isPro) return FREE_STORAGE_QUOTA_BYTES;
  return PRO_STORAGE_QUOTA_BYTES + normalizeStorageAddonSteps(extraStorageSteps) * STORAGE_ADDON_STEP_BYTES;
}

/** Gesamtes Speicherkontingent des Kontos in Bytes. */
export function getStorageQuotaBytes(isPro: boolean, extraStorageSteps = 0): number {
  return getEffectiveStorageQuotaBytes(isPro, extraStorageSteps);
}

export function getStorageQuotaLabel(isPro: boolean, extraStorageSteps = 0): string {
  if (!isPro) return "1,5 GB";
  const steps = normalizeStorageAddonSteps(extraStorageSteps);
  return steps > 0 ? `${20 + steps * STORAGE_ADDON_STEP_GB} GB` : "20 GB";
}

export function getStorageQuotaMessage(isPro: boolean, extraStorageSteps = 0): string {
  const label = getStorageQuotaLabel(isPro, extraStorageSteps);
  return isPro
    ? `Dein Pro-Speicherkontingent von ${label} ist ausgeschöpft. Lösche Dateien oder Produkte, um neuen Speicher freizugeben, oder buche ein Speicher-Add-on hinzu.`
    : "Dein kostenloses Speicherkontingent von 1,5 GB ist ausgeschöpft. Lösche Dateien oder Produkte oder wechsle zu Pro (20 GB).";
}

/** Kompatible Aliase für bestehende Aufrufer. */
export function getFileSizeLimitBytes(isPro: boolean, extraStorageSteps = 0): number {
  return getEffectiveStorageQuotaBytes(isPro, extraStorageSteps);
}

export function getFileSizeLimitLabel(isPro: boolean, extraStorageSteps = 0): string {
  return getStorageQuotaLabel(isPro, extraStorageSteps);
}

export function getFileSizeLimitMessage(isPro: boolean, extraStorageSteps = 0): string {
  return getStorageQuotaMessage(isPro, extraStorageSteps);
}

export function sumFileSizes(sizes: readonly (number | null | undefined)[]): number {
  return sizes.reduce<number>((total, size) => total + Math.max(0, Number(size) || 0), 0);
}

export function getRemainingStorageBytes(usedBytes: number, isPro: boolean, extraStorageSteps = 0): number {
  const used = Math.max(0, Number(usedBytes) || 0);
  return Math.max(0, getEffectiveStorageQuotaBytes(isPro, extraStorageSteps) - used);
}

/** Prüft, ob nach dem Hinzufügen von `addBytes` das Kontingent überschritten wird. */
export function getStorageQuotaError(
  usedBytes: number,
  addBytes: number,
  isPro: boolean,
  extraStorageSteps = 0,
): string | null {
  const used = Math.max(0, Number(usedBytes) || 0);
  const add = Math.max(0, Number(addBytes) || 0);
  if (used + add <= getEffectiveStorageQuotaBytes(isPro, extraStorageSteps)) return null;
  const remaining = getRemainingStorageBytes(used, isPro, extraStorageSteps);
  return `${getStorageQuotaMessage(isPro, extraStorageSteps)} (${formatStorageUsage(used, isPro, extraStorageSteps)}, verbleibend ${formatStorageAmount(remaining)}).`;
}

/** Kompatibler Alias: `totalBytes` ist das gesamte Konto-Kontingent. */
export function getTotalFileSizeError(totalBytes: number, isPro: boolean, extraStorageSteps = 0): string | null {
  return getStorageQuotaError(0, totalBytes, isPro, extraStorageSteps);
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
export function formatStorageUsage(usedBytes: number, isPro: boolean, extraStorageSteps = 0): string {
  return `${formatStorageAmount(usedBytes)} von ${getStorageQuotaLabel(isPro, extraStorageSteps)} genutzt`;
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

export type StorageLimitListing = {
  id: string;
  /** Gespeicherte Dateigröße dieses Produkts in Bytes. */
  fileBytes: number;
  /** ISO-Zeitpunkt der Erstellung, für deterministische Sortierung. */
  createdAt: string;
  /** Nur aktive (veröffentlichte) Produkte kommen für eine Pause infrage. */
  isActive?: boolean;
};

/**
 * Wählt aktive Produkte zur Pause aus, bis der verbleibende aktive Speicher
 * <= dem effektiven Kontingent liegt. Größte Produkte zuerst, danach neueste zuerst.
 * Es wird nie etwas gelöscht — die Rückgabe enthält nur Produkt-IDs zum Pausieren.
 */
export function selectListingsToPauseForStorageLimit(input: {
  listings: readonly StorageLimitListing[];
  isPro: boolean;
  extraStorageSteps?: number;
  /** Optional bereits genutzter Speicher außerhalb der Liste (z. B. pausierte Dateien). */
  baseUsedBytes?: number;
}): string[] {
  const quota = getEffectiveStorageQuotaBytes(input.isPro, input.extraStorageSteps ?? 0);
  const active = input.listings.filter((listing) => listing.isActive !== false);
  let remaining = Math.max(0, Number(input.baseUsedBytes) || 0) + sumFileSizes(active.map((l) => l.fileBytes));
  if (remaining <= quota) return [];
  const ordered = [...active].sort((a, b) => {
    const sizeDiff = Math.max(0, Number(b.fileBytes) || 0) - Math.max(0, Number(a.fileBytes) || 0);
    if (sizeDiff !== 0) return sizeDiff;
    const timeA = Date.parse(a.createdAt) || 0;
    const timeB = Date.parse(b.createdAt) || 0;
    if (timeB !== timeA) return timeB - timeA;
    return a.id.localeCompare(b.id);
  });
  const pauseIds: string[] = [];
  for (const listing of ordered) {
    if (remaining <= quota) break;
    const size = Math.max(0, Number(listing.fileBytes) || 0);
    pauseIds.push(listing.id);
    remaining -= size;
  }
  return pauseIds;
}

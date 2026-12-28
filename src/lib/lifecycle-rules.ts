/**
 * Lebenszyklus-Regeln für Produkte und Pro-Shop-Code (browser-safe, rein).
 * Produkte mit mindestens einem Verkauf werden NIE automatisch gelöscht.
 */

export const INACTIVITY_WARN_DAYS = 60;
export const INACTIVITY_PAUSE_DAYS = 90;
export const DELETE_AFTER_PAUSE_DAYS = 15;
export const FINAL_DELETE_WARN_DAYS = 5;
export const SHOP_CODE_DELETE_AFTER_PAUSE_DAYS = 90;

/** Tag 100 = 90 + 15 − 5: letzte Warnung 5 Tage vor der möglichen Löschung (Tag 105). */
export const DELETE_WARN_DAYS = INACTIVITY_PAUSE_DAYS + DELETE_AFTER_PAUSE_DAYS - FINAL_DELETE_WARN_DAYS;
/** Tag 105 = 90 + 15: frühester Zeitpunkt für eine automatische Löschung ohne Verkäufe. */
export const DELETE_ELIGIBLE_DAYS = INACTIVITY_PAUSE_DAYS + DELETE_AFTER_PAUSE_DAYS;
/** Shop-Code: Warnung 5 Tage vor Ablauf der 90-Tage-Frist. */
export const SHOP_CODE_WARN_DAYS = SHOP_CODE_DELETE_AFTER_PAUSE_DAYS - FINAL_DELETE_WARN_DAYS;

export type ListingLifecycleStage =
  | "active"
  | "warn_60d"
  | "paused_inactive"
  | "warn_delete_5d"
  | "eligible_for_delete";

export type ListingLifecycleResult = {
  stage: ListingLifecycleStage;
  daysInactive: number;
  /** Zwingend: Produkte mit Verkäufen dürfen nie automatisch gelöscht werden. */
  canAutoDelete: boolean;
  shouldPause: boolean;
  warning: "none" | "warn_60d" | "warn_delete_5d";
  daysUntilDelete: number | null;
};

const DAY_MS = 86_400_000;

function toTimestamp(value: string | number | Date | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Bewertet ein Produkt anhand der Zeit seit der letzten Aktivität
 * (letzter Verkauf, Reaktivierung oder Erstellung).
 */
export function evaluateListingLifecycle(input: {
  salesCount: number;
  /** ISO-Zeitpunkt der letzten Aktivität (z. B. letzter Verkauf oder Reset). */
  lastActivityAt: string | number | Date;
  now?: string | number | Date;
  status?: string | null;
}): ListingLifecycleResult {
  const nowMs = toTimestamp(input.now ?? Date.now()) ?? Date.now();
  const lastMs = toTimestamp(input.lastActivityAt) ?? nowMs;
  const daysInactive = Math.max(0, Math.floor((nowMs - lastMs) / DAY_MS));
  const salesCount = Math.max(0, Math.floor(Number(input.salesCount) || 0));
  const hasSales = salesCount > 0;
  const paused = input.status === "draft" || input.status === "paused" || input.status === "archived";

  if (daysInactive >= DELETE_ELIGIBLE_DAYS) {
    if (hasSales) {
      return {
        stage: "paused_inactive",
        daysInactive,
        canAutoDelete: false,
        shouldPause: !paused,
        warning: "none",
        daysUntilDelete: null,
      };
    }
    return {
      stage: "eligible_for_delete",
      daysInactive,
      canAutoDelete: true,
      shouldPause: true,
      warning: "warn_delete_5d",
      daysUntilDelete: 0,
    };
  }

  if (daysInactive >= DELETE_WARN_DAYS) {
    if (hasSales) {
      return {
        stage: "paused_inactive",
        daysInactive,
        canAutoDelete: false,
        shouldPause: !paused,
        warning: "none",
        daysUntilDelete: null,
      };
    }
    return {
      stage: "warn_delete_5d",
      daysInactive,
      canAutoDelete: false,
      shouldPause: !paused,
      warning: "warn_delete_5d",
      daysUntilDelete: DELETE_ELIGIBLE_DAYS - daysInactive,
    };
  }

  if (daysInactive >= INACTIVITY_PAUSE_DAYS) {
    return {
      stage: "paused_inactive",
      daysInactive,
      canAutoDelete: false,
      shouldPause: !paused,
      warning: "none",
      daysUntilDelete: hasSales ? null : DELETE_ELIGIBLE_DAYS - daysInactive,
    };
  }

  if (daysInactive >= INACTIVITY_WARN_DAYS) {
    return {
      stage: "warn_60d",
      daysInactive,
      canAutoDelete: false,
      shouldPause: false,
      warning: "warn_60d",
      daysUntilDelete: null,
    };
  }

  return {
    stage: "active",
    daysInactive,
    canAutoDelete: false,
    shouldPause: false,
    warning: "none",
    daysUntilDelete: null,
  };
}

/**
 * Pausiert ein Produkt nie sofort endgültig: Verkäufe schützen vor Löschung.
 * Hilfsfunktion für Aufrufer, die den Status setzen.
 */
export function pauseReasonForStage(stage: ListingLifecycleStage): string | null {
  if (stage === "paused_inactive" || stage === "warn_delete_5d" || stage === "eligible_for_delete") {
    return "inactivity";
  }
  return null;
}

/** Referenzzeitpunkt für die Inaktivität: letzter Verkauf, Reset oder Erstellung. */
export function inactivityReference(input: {
  createdAt: string | number | Date;
  lastSaleAt?: string | number | Date | null;
  lifecycleResetAt?: string | number | Date | null;
}): number {
  const candidates = [
    toTimestamp(input.createdAt),
    toTimestamp(input.lastSaleAt ?? null),
    toTimestamp(input.lifecycleResetAt ?? null),
  ].filter((value): value is number => value !== null);
  return candidates.length ? Math.max(...candidates) : Date.now();
}

export type ShopCodeLifecycleStage = "none" | "active" | "paused" | "warn_delete_5d" | "eligible_for_delete";

export type ShopCodeLifecycleResult = {
  stage: ShopCodeLifecycleStage;
  daysPaused: number;
  canDelete: boolean;
  warning: "none" | "warn_delete_5d";
  /** Zeitpunkt, ab dem der Shop-Code als pausiert gilt. */
  pausedSince: string | null;
};

/**
 * Pro-Shop-Code: Bei aktivem Pro aktiv. Endet Pro, wird der Code nur pausiert
 * (shop_code_paused_at) und erst nach 90 Tagen zur Löschung freigegeben.
 */
export function evaluateShopCodeLifecycle(input: {
  isPro: boolean;
  proExpiresAt?: string | number | Date | null;
  shopCodePausedAt?: string | number | Date | null;
  hasCode?: boolean;
  now?: string | number | Date;
}): ShopCodeLifecycleResult {
  const nowMs = toTimestamp(input.now ?? Date.now()) ?? Date.now();
  if (input.isPro) {
    return { stage: input.hasCode === false ? "none" : "active", daysPaused: 0, canDelete: false, warning: "none", pausedSince: null };
  }
  const pauseStartMs = toTimestamp(input.shopCodePausedAt ?? null) ?? toTimestamp(input.proExpiresAt ?? null);
  if (pauseStartMs === null) {
    // Ohne bekannten Pause-Zeitpunkt gibt es keinen belastbaren Löschzeitraum.
    return { stage: "none", daysPaused: 0, canDelete: false, warning: "none", pausedSince: null };
  }
  const daysPaused = Math.max(0, Math.floor((nowMs - pauseStartMs) / DAY_MS));
  const pausedSince = new Date(pauseStartMs).toISOString();
  if (daysPaused >= SHOP_CODE_DELETE_AFTER_PAUSE_DAYS) {
    return { stage: "eligible_for_delete", daysPaused, canDelete: true, warning: "warn_delete_5d", pausedSince };
  }
  if (daysPaused >= SHOP_CODE_WARN_DAYS) {
    return {
      stage: "warn_delete_5d",
      daysPaused,
      canDelete: false,
      warning: "warn_delete_5d",
      pausedSince,
    };
  }
  return { stage: "paused", daysPaused, canDelete: false, warning: "none", pausedSince };
}

/** Stabiler localStorage-Schlüssel für die einmalige Startseiten-Warnung pro Ereignis. */
export function lifecycleBannerKey(listingId: string, event: "warn_60d" | "warn_delete_5d"): string {
  return `creahq:lifecycle:${event}:${listingId}`;
}

// Reine, testbare Regeln für den temporären Einzel-Boost.
// WICHTIG: Boost ist getrennt vom Pro Spotlight und erscheint nur in
// Kategorie-/Suchergebnissen, nie in der Startseiten-Leiste "Pro Spotlight".

export const BOOST_DURATION_DAYS = 7;
export const BOOST_DURATION_OPTIONS = [7, 14] as const;
export const BOOST_PRICE_CENTS = 490; // 4,90 € Startwert, konfigurierbar
export const BOOST_MAX_PER_PAGE = 3;
export const BOOST_LABEL = "Gesponsert";

export type BoostStatus = "active" | "expired" | "paused" | "canceled";

export type BoostInput = {
  listingStatus: string; // published | draft | ...
  moderationStatus: string; // approved | pending | rejected
  isSellerOwner: boolean;
  isPublished: boolean;
};

export function canBoostListing(input: BoostInput): { ok: boolean; reason?: string } {
  if (!input.isPublished) return { ok: false, reason: "Nur veröffentlichte Produkte können geboostet werden." };
  if (input.listingStatus !== "published") return { ok: false, reason: "Nur veröffentlichte Produkte können geboostet werden." };
  if (input.moderationStatus !== "approved") return { ok: false, reason: "Nur freigegebene Produkte können geboostet werden." };
  if (input.isSellerOwner === false) return { ok: false, reason: "Nur eigene Produkte können geboostet werden." };
  return { ok: true };
}

export function isBoostActive(params: { startsAt: string | null; endsAt: string | null; now: Date; paused?: boolean; hidden?: boolean }): boolean {
  if (params.paused || params.hidden) return false;
  if (!params.startsAt || !params.endsAt) return false;
  const start = Date.parse(params.startsAt);
  const end = Date.parse(params.endsAt);
  const nowMs = params.now.getTime();
  return Number.isFinite(start) && Number.isFinite(end) && nowMs >= start && nowMs < end;
}

export function boostEndsAt(start: Date, days: number = BOOST_DURATION_DAYS): Date {
  const d = new Date(start.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * Markiert aktive Boosts bis zur Höchstzahl und zieht sie in Kategorie-/Suchergebnissen nach oben.
 * Weitere aktive Boosts über dem Limit behalten ihre normale Reihenfolge und erhalten kein Label.
 */
export function applyBoostPriority<T extends { boosted_at?: string | null; boosted_until?: string | null }>(
  items: T[],
  now: Date,
  max: number = BOOST_MAX_PER_PAGE,
): (T & { boosted: boolean })[] {
  const limit = Math.max(0, Math.floor(max));
  const boosted: (T & { boosted: boolean })[] = [];
  const rest: (T & { boosted: boolean })[] = [];
  for (const item of items) {
    const active = isBoostActive({
      startsAt: item.boosted_at ?? null,
      endsAt: item.boosted_until ?? null,
      now,
    });
    if (active && boosted.length < limit) boosted.push({ ...item, boosted: true });
    else rest.push({ ...item, boosted: false });
  }
  return [...boosted, ...rest];
}

export function boostBadgeLabel(isBoosted: boolean): string | null {
  return shouldShowBoostLabel(isBoosted) ? BOOST_LABEL : null;
}

/** Preis aus ENV (Cent) lesen, sonst Startwert 4,90 €. */
export function resolveBoostPriceCents(configured?: string | number | null): number {
  const parsed = typeof configured === "number" ? configured : Number(configured);
  if (Number.isFinite(parsed) && parsed >= 100) return Math.round(parsed);
  return BOOST_PRICE_CENTS;
}

export function limitBoostedResults<T>(items: T[], max: number = BOOST_MAX_PER_PAGE): T[] {
  return items.slice(0, Math.max(0, max));
}

export function shouldShowBoostLabel(isBoosted: boolean): boolean {
  return isBoosted;
}

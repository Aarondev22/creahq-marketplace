// Reine, testbare Regeln für Startzeitplanung (geplanter Drop) und Pre-Save.

export const SCHEDULED_PUBLISH_MIN_DAYS = 1;
export const SCHEDULED_PUBLISH_MAX_DAYS = 90;

export type ScheduledPublishInput = {
  publishAt: string | null; // ISO UTC
  now: Date;
};

export function validateScheduledPublishAt(input: ScheduledPublishInput): { ok: boolean; error?: string } {
  if (!input.publishAt) return { ok: true }; // optional
  const ts = Date.parse(input.publishAt);
  if (!Number.isFinite(ts)) return { ok: false, error: "Ungültiges Veröffentlichungsdatum." };
  const nowMs = input.now.getTime();
  const minMs = nowMs + SCHEDULED_PUBLISH_MIN_DAYS * 24 * 60 * 60 * 1000;
  const maxMs = nowMs + SCHEDULED_PUBLISH_MAX_DAYS * 24 * 60 * 60 * 1000;
  if (ts < minMs) return { ok: false, error: "Das Veröffentlichungsdatum muss mindestens 1 Tag in der Zukunft liegen." };
  if (ts > maxMs) return { ok: false, error: "Das Veröffentlichungsdatum darf höchstens 90 Tage in der Zukunft liegen." };
  return { ok: true };
}

export function isListingLive(publishAt: string | null, now: Date): boolean {
  if (!publishAt) return true;
  const ts = Date.parse(publishAt);
  if (!Number.isFinite(ts)) return false;
  return ts <= now.getTime();
}

export function isListingPreviewOnly(publishAt: string | null, now: Date): boolean {
  return !isListingLive(publishAt, now);
}

export function canEditScheduledPublish(params: { publishAt: string | null; now: Date; alreadyLive: boolean }): { ok: boolean; error?: string } {
  if (params.alreadyLive) {
    if (params.publishAt && isListingPreviewOnly(params.publishAt, params.now)) {
      return { ok: false, error: "Bereits veröffentlichte Produkte können nicht zurück in die Zukunft gesetzt werden." };
    }
    return { ok: true };
  }
  return validateScheduledPublishAt({ publishAt: params.publishAt, now: params.now });
}

/** Vorschaukarte: Startdatum in der lokalen Browser-Zeitzone anzeigen. */
export function formatPublishDateLocal(publishAt: string): string {
  const d = new Date(publishAt);
  if (!Number.isFinite(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `Erscheint am ${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} um ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** ISO (UTC) -> Wert für <input type="datetime-local"> in lokaler Zeitzone. */
export function toLocalDateTimeInput(publishAt: string): string {
  const d = new Date(publishAt);
  if (!Number.isFinite(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Wert aus <input type="datetime-local"> (lokal) -> ISO UTC. */
export function fromDateTimeLocalInput(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const d = new Date(trimmed);
  if (!Number.isFinite(d.getTime())) return null;
  return d.toISOString();
}

/** Vorschaukarte: nur öffentliche Felder zeigen, alle Kauf- und Inhaltsdaten leeren. */
export function minimizeScheduledPreviewListing<T extends Record<string, unknown>>(row: T): T {
  return {
    ...row,
    price_cents: 0,
    currency: "",
    price_model: "fixed",
    billing_interval: "one_time",
    sale_type: "fixed",
    auction_start_cents: null,
    auction_min_increment_cents: 0,
    auction_ends_at: null,
    auction_current_bid_cents: null,
    auction_current_bidder_id: null,
    auction_sold_at: null,
    description: null,
    tags: [],
    images: [],
    shipping_mode: "",
    shipping_price_cents: 0,
    shipping_carrier: null,
    processing_time: null,
    location: null,
    condition: null,
    stock: null,
    has_commercial_license: false,
    commercial_price_cents: 0,
    license_standard_text: null,
    license_commercial_text: null,
    order_bump_listing_id: null,
    generates_license_key: false,
    compatibility: null,
    boosted_until: null,
    boosted_at: null,
    boosted: false,
    spotlight: false,
    download_count: 0,
    file_badge: null,
    moderation_note: null,
    pause_reason: null,
    paused_until: null,
  };
}

/** Vorschaukarte: Seller-Daten auf öffentliche Anzeige-Felder begrenzen. */
export function minimizeScheduledPreviewSeller<T extends Record<string, unknown>>(seller: T | null): T | null {
  if (!seller) return null;
  return {
    id: seller.id,
    handle: seller.handle ?? null,
    display_name: seller.display_name ?? null,
    avatar_url: seller.avatar_url ?? null,
    is_pro: seller.is_pro ?? false,
    is_verified: seller.is_verified ?? false,
    pro_expires_at: seller.pro_expires_at ?? null,
    shop_badges: seller.shop_badges ?? [],
    is_founding_creator: seller.is_founding_creator ?? false,
    shop_imprint: null,
    shop_theme: null,
    tax_status: null,
    business_name: null,
    business_address: null,
  } as unknown as T;
}

/** Einmalige Benachrichtigung an Pre-Save-Nutzer ab Starttermin, nie doppelt. */
export function shouldNotifyPresave(params: { notifiedAt: string | null; publishAt: string | null; now: Date }): boolean {
  if (params.notifiedAt) return false;
  if (!params.publishAt) return false;
  const ts = Date.parse(params.publishAt);
  if (!Number.isFinite(ts)) return false;
  return ts <= params.now.getTime();
}

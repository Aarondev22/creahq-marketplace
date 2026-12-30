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

/** Serverseitige Sperre: Kauf, Gebot und Download sind erst ab publish_at <= now() erlaubt. */
export function isListingPurchasable(publishAt: string | null, now: Date): boolean {
  return isListingLive(publishAt, now);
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

export function formatPublishDateUtc(publishAt: string): string {
  const d = new Date(publishAt);
  if (!Number.isFinite(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} um ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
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

/** Einmalige Benachrichtigung an Pre-Save-Nutzer ab Starttermin, nie doppelt. */
export function shouldNotifyPresave(params: { notifiedAt: string | null; publishAt: string | null; now: Date }): boolean {
  if (params.notifiedAt) return false;
  if (!params.publishAt) return false;
  const ts = Date.parse(params.publishAt);
  if (!Number.isFinite(ts)) return false;
  return ts <= params.now.getTime();
}

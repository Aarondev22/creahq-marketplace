import { describe, expect, it } from "vitest";
import {
  SCHEDULED_PUBLISH_MAX_DAYS,
  canEditScheduledPublish,
  formatPublishDateLocal,
  formatPublishDateUtc,
  fromDateTimeLocalInput,
  isListingLive,
  isListingPreviewOnly,
  isListingPurchasable,
  shouldNotifyPresave,
  toLocalDateTimeInput,
  validateScheduledPublishAt,
} from "./scheduled-publish-rules";

describe("Startzeitplanung", () => {
  const now = new Date("2026-12-29T12:00:00.000Z");
  it("akzeptiert null (sofort)", () => {
    expect(validateScheduledPublishAt({ publishAt: null, now })).toEqual({ ok: true });
  });
  it("lehnt zu nahes Datum ab", () => {
    expect(validateScheduledPublishAt({ publishAt: "2026-12-29T13:00:00.000Z", now }).ok).toBe(false);
  });
  it("lehnt zu fernes Datum ab", () => {
    const far = new Date(now.getTime() + (SCHEDULED_PUBLISH_MAX_DAYS + 1) * 24 * 60 * 60 * 1000).toISOString();
    expect(validateScheduledPublishAt({ publishAt: far, now }).ok).toBe(false);
  });
  it("akzeptiert gültiges Datum", () => {
    const ok = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000).toISOString();
    expect(validateScheduledPublishAt({ publishAt: ok, now })).toEqual({ ok: true });
  });
  it("erkennt Live/Preview", () => {
    expect(isListingLive("2026-12-28T00:00:00.000Z", now)).toBe(true);
    expect(isListingLive("2026-12-30T00:00:00.000Z", now)).toBe(false);
    expect(isListingPreviewOnly("2026-12-30T00:00:00.000Z", now)).toBe(true);
  });
  it("ist exakt ab publish_at live und behandelt ungültige Daten als nicht live", () => {
    expect(isListingLive("2026-12-29T12:00:00.000Z", now)).toBe(true);
    expect(isListingLive("2026-12-29T12:00:01.000Z", now)).toBe(false);
    expect(isListingLive("kein-datum", now)).toBe(false);
    expect(isListingPurchasable("2026-12-29T12:00:00.000Z", now)).toBe(true);
    expect(isListingPurchasable("2026-12-29T12:00:01.000Z", now)).toBe(false);
    expect(isListingPreviewOnly("kein-datum", now)).toBe(true);
  });
  it("sperrt Kauf/Gebot/Download vor Startzeit", () => {
    const future = "2026-12-30T00:00:00.000Z";
    expect(isListingPurchasable(future, now)).toBe(false);
    expect(isListingPurchasable("2026-12-28T00:00:00.000Z", now)).toBe(true);
    expect(isListingPurchasable(null, now)).toBe(true);
  });
  it("verhindert Zurücksetzen nach Livegang, erlaubt aber Änderungen ohne neue Planung", () => {
    expect(canEditScheduledPublish({ publishAt: "2026-12-30T00:00:00.000Z", now, alreadyLive: true }).ok).toBe(false);
    expect(canEditScheduledPublish({ publishAt: null, now, alreadyLive: true })).toEqual({ ok: true });
  });
  it("prüft Zeitplan-Änderungen vor Livegang", () => {
    const valid = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const tooSoon = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
    const tooFar = new Date(now.getTime() + (SCHEDULED_PUBLISH_MAX_DAYS + 1) * 24 * 60 * 60 * 1000).toISOString();
    expect(canEditScheduledPublish({ publishAt: valid, now, alreadyLive: false })).toEqual({ ok: true });
    expect(canEditScheduledPublish({ publishAt: null, now, alreadyLive: false })).toEqual({ ok: true });
    expect(canEditScheduledPublish({ publishAt: tooSoon, now, alreadyLive: false }).ok).toBe(false);
    expect(canEditScheduledPublish({ publishAt: tooFar, now, alreadyLive: false }).ok).toBe(false);
  });
  it("formatiert UTC und lokal", () => {
    expect(formatPublishDateUtc("2026-12-30T14:05:00.000Z")).toContain("UTC");
    expect(formatPublishDateLocal("2026-12-30T14:05:00.000Z")).toMatch(/^Erscheint am \d{2}\.\d{2}\.\d{4} um \d{2}:\d{2}$/);
  });
  it("wandelt lokale Eingabe in UTC und zurück", () => {
    const iso = fromDateTimeLocalInput("2026-12-30T14:05");
    expect(iso).toBeTruthy();
    expect(toLocalDateTimeInput(iso!)).toBe("2026-12-30T14:05");
    expect(fromDateTimeLocalInput("")).toBeNull();
  });
  it("benachrichtigt Pre-Save nur einmal ab Starttermin", () => {
    const publishAt = "2026-12-29T12:00:00.000Z";
    expect(shouldNotifyPresave({ notifiedAt: null, publishAt, now })).toBe(true);
    expect(shouldNotifyPresave({ notifiedAt: null, publishAt: "2026-12-29T12:00:00.000Z", now })).toBe(true);
    expect(shouldNotifyPresave({ notifiedAt: "2026-12-29T12:01:00.000Z", publishAt, now })).toBe(false);
    expect(shouldNotifyPresave({ notifiedAt: null, publishAt: "2026-12-30T12:00:00.000Z", now })).toBe(false);
    expect(shouldNotifyPresave({ notifiedAt: null, publishAt: null, now })).toBe(false);
  });
});

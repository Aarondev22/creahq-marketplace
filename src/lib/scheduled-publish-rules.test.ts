import { describe, expect, it } from "vitest";
import { SCHEDULED_PUBLISH_MAX_DAYS, canEditScheduledPublish, formatPublishDateUtc, isListingLive, isListingPreviewOnly, validateScheduledPublishAt } from "./scheduled-publish-rules";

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
  it("verhindert Zurücksetzen nach Livegang", () => {
    expect(canEditScheduledPublish({ publishAt: "2026-12-30T00:00:00.000Z", now, alreadyLive: true }).ok).toBe(false);
  });
  it("formatiert UTC", () => {
    expect(formatPublishDateUtc("2026-12-30T14:05:00.000Z")).toContain("UTC");
  });
});
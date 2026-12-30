import { describe, expect, it } from "vitest";
import {
  SCHEDULED_PUBLISH_MAX_DAYS,
  canEditScheduledPublish,
  formatPublishDateLocal,
  fromDateTimeLocalInput,
  isListingLive,
  isListingPreviewOnly,
  minimizeScheduledPreviewListing,
  minimizeScheduledPreviewSeller,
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
    expect(isListingPreviewOnly("kein-datum", now)).toBe(true);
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
  it("formatiert lokal", () => {
    expect(formatPublishDateLocal("2026-12-30T14:05:00.000Z")).toMatch(/^Erscheint am \d{2}\.\d{2}\.\d{4} um \d{2}:\d{2}$/);
  });
  it("wandelt lokale Eingabe in UTC und zurück", () => {
    const iso = fromDateTimeLocalInput("2026-12-30T14:05");
    expect(iso).toBeTruthy();
    expect(toLocalDateTimeInput(iso!)).toBe("2026-12-30T14:05");
    expect(fromDateTimeLocalInput("")).toBeNull();
  });
  it("minimiert Vorschaudaten vor dem Start", () => {
    const preview = minimizeScheduledPreviewListing({
      id: "l1",
      title: "Geheimer Drop",
      cover_url: "https://img.example/cover.jpg",
      category: "Vorlagen",
      kind: "digital",
      publish_at: "2026-12-30T12:00:00.000Z",
      price_cents: 4900,
      description: "Nur für Käufer",
      tags: ["intern"],
      images: ["https://img.example/1.jpg", "https://img.example/2.jpg"],
      license_standard_text: "Lizenztext",
      license_commercial_text: "Kommerzieller Lizenztext",
      auction_start_cents: 1000,
      auction_current_bid_cents: 2500,
      download_count: 12,
      file_badge: "ZIP · 12 MB",
    });
    expect(preview).toMatchObject({
      id: "l1",
      title: "Geheimer Drop",
      cover_url: "https://img.example/cover.jpg",
      category: "Vorlagen",
      kind: "digital",
      publish_at: "2026-12-30T12:00:00.000Z",
      price_cents: 0,
      description: null,
      tags: [],
      images: [],
      license_standard_text: null,
      license_commercial_text: null,
      auction_start_cents: null,
      auction_current_bid_cents: null,
      download_count: 0,
      file_badge: null,
    });
    expect(preview).not.toMatchObject({ description: "Nur für Käufer", tags: ["intern"] });
  });

  it("begrenzt Verkäuferdaten in der Vorschau", () => {
    const seller = minimizeScheduledPreviewSeller({
      id: "s1",
      handle: "mara",
      display_name: "Mara",
      avatar_url: "https://img.example/a.jpg",
      is_pro: true,
      is_verified: true,
      shop_badges: ["founder"],
      shop_imprint: "Privatadresse",
      tax_status: "business",
      business_name: "Mara GmbH",
      business_address: "Musterstraße 1",
    });
    expect(seller).toMatchObject({ id: "s1", handle: "mara", display_name: "Mara", shop_badges: ["founder"] });
    expect(seller).toMatchObject({
      shop_imprint: null,
      shop_theme: null,
      tax_status: null,
      business_name: null,
      business_address: null,
    });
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

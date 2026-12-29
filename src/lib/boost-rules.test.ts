import { describe, expect, it } from "vitest";
import { BOOST_DURATION_DAYS, BOOST_MAX_PER_PAGE, boostEndsAt, canBoostListing, isBoostActive, limitBoostedResults } from "./boost-rules";

describe("Boost-Regeln", () => {
  it("erlaubt Boost nur für veröffentlichte, freigegebene, eigene Produkte", () => {
    expect(canBoostListing({ listingStatus: "published", moderationStatus: "approved", isSellerOwner: true, isPublished: true })).toEqual({ ok: true });
    expect(canBoostListing({ listingStatus: "draft", moderationStatus: "approved", isSellerOwner: true, isPublished: true }).ok).toBe(false);
    expect(canBoostListing({ listingStatus: "published", moderationStatus: "pending", isSellerOwner: true, isPublished: true }).ok).toBe(false);
    expect(canBoostListing({ listingStatus: "published", moderationStatus: "approved", isSellerOwner: false, isPublished: true }).ok).toBe(false);
  });
  it("prüft aktive Boost-Zeiträume", () => {
    const now = new Date("2026-12-29T12:00:00.000Z");
    expect(isBoostActive({ startsAt: "2026-12-28T00:00:00.000Z", endsAt: "2026-12-31T00:00:00.000Z", now })).toBe(true);
    expect(isBoostActive({ startsAt: "2026-12-30T00:00:00.000Z", endsAt: "2026-12-31T00:00:00.000Z", now })).toBe(false);
    expect(isBoostActive({ startsAt: "2026-12-28T00:00:00.000Z", endsAt: "2026-12-28T00:00:00.000Z", now })).toBe(false);
    expect(isBoostActive({ startsAt: "2026-12-28T00:00:00.000Z", endsAt: "2026-12-31T00:00:00.000Z", now, paused: true })).toBe(false);
  });
  it("berechnet Boost-Ende aus Laufzeit", () => {
    const start = new Date("2026-12-29T12:00:00.000Z");
    expect(boostEndsAt(start, BOOST_DURATION_DAYS).toISOString()).toBe("2027-01-05T12:00:00.000Z");
  });
  it("begrenzt geboostete Treffer pro Seite", () => {
    expect(limitBoostedResults([1, 2, 3, 4, 5], BOOST_MAX_PER_PAGE)).toHaveLength(BOOST_MAX_PER_PAGE);
  });
});
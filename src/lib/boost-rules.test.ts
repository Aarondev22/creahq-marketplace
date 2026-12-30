import { describe, expect, it } from "vitest";
import {
  BOOST_DURATION_DAYS,
  BOOST_LABEL,
  BOOST_MAX_PER_PAGE,
  BOOST_PRICE_CENTS,
  applyBoostPriority,
  boostBadgeLabel,
  boostEndsAt,
  canBoostListing,
  isBoostActive,
  limitBoostedResults,
  resolveBoostPriceCents,
  shouldShowBoostLabel,
} from "./boost-rules";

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
  it("zieht höchstens drei aktive Boosts nach oben und kennzeichnet sie", () => {
    const now = new Date("2026-12-29T12:00:00.000Z");
    const active = { boosted_at: "2026-12-28T00:00:00.000Z", boosted_until: "2027-01-04T00:00:00.000Z" };
    const expired = { boosted_at: "2026-12-20T00:00:00.000Z", boosted_until: "2026-12-27T00:00:00.000Z" };
    const items = [
      { id: "normal-1", boosted_at: null, boosted_until: null },
      { id: "boost-1", ...active },
      { id: "boost-2", ...active },
      { id: "boost-3", ...active },
      { id: "boost-4", ...active },
      { id: "expired", ...expired },
    ];
    const ordered = applyBoostPriority(items, now);
    expect(ordered.slice(0, 3).map((item) => item.id)).toEqual(["boost-1", "boost-2", "boost-3"]);
    expect(ordered.slice(0, 3).every((item) => item.boosted)).toBe(true);
    expect(ordered.find((item) => item.id === "boost-4")?.boosted).toBe(false);
    expect(ordered.find((item) => item.id === "expired")?.boosted).toBe(false);
    expect(ordered.filter((item) => item.boosted)).toHaveLength(BOOST_MAX_PER_PAGE);
  });
  it("kennzeichnet geboostete Produkte mit Label Gesponsert", () => {
    expect(BOOST_LABEL).toBe("Gesponsert");
    expect(shouldShowBoostLabel(true)).toBe(true);
    expect(boostBadgeLabel(true)).toBe("Gesponsert");
    expect(boostBadgeLabel(false)).toBeNull();
  });
  it("nutzt 4,90 € als konfigurierbaren Preis-Startwert", () => {
    expect(BOOST_PRICE_CENTS).toBe(490);
    expect(resolveBoostPriceCents(undefined)).toBe(490);
    expect(resolveBoostPriceCents("590")).toBe(590);
    expect(resolveBoostPriceCents("0")).toBe(490);
  });
});

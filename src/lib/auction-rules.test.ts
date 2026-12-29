import { describe, expect, it } from "vitest";
import {
  AUCTION_DURATION_DAYS,
  auctionEndsAt,
  auctionPhase,
  extendedAuctionEndsAt,
  formatTimeLeft,
  nextMinimumBidCents,
  validateAuctionCheckout,
  validateAuctionSetup,
  validateBidAmount,
} from "./auction-rules";

describe("Auktion einrichten", () => {
  it("prüft Startpreis, Mindestschritt und Laufzeit", () => {
    expect(validateAuctionSetup({ startCents: 100, incrementCents: 50, durationDays: 3 })).toBeNull();
    expect(validateAuctionSetup({ startCents: 99, incrementCents: 50, durationDays: 3 })).toContain("1,00 €");
    expect(validateAuctionSetup({ startCents: 500, incrementCents: 49, durationDays: 3 })).toContain("0,50 €");
    expect(validateAuctionSetup({ startCents: 500, incrementCents: 100, durationDays: 0 })).toContain("Laufzeit");
    expect(validateAuctionSetup({ startCents: 500, incrementCents: 100, durationDays: 31 })).toContain("Laufzeit");
    expect(AUCTION_DURATION_DAYS).toContain(7);
  });

  it("berechnet das Ende aus der Laufzeit", () => {
    const now = new Date("2026-12-29T12:00:00.000Z");
    expect(auctionEndsAt(1, now).toISOString()).toBe("2026-12-30T12:00:00.000Z");
    expect(auctionEndsAt(7, now).toISOString()).toBe("2027-01-05T12:00:00.000Z");
  });
});

describe("Gebote", () => {
  it("startet beim Startpreis und addiert danach den Mindestschritt", () => {
    expect(nextMinimumBidCents({ startCents: 1000, currentBidCents: null, incrementCents: 100 })).toBe(1000);
    expect(nextMinimumBidCents({ startCents: 1000, currentBidCents: 1000, incrementCents: 100 })).toBe(1100);
    expect(nextMinimumBidCents({ startCents: 1000, currentBidCents: 1550, incrementCents: 50 })).toBe(1600);
  });

  it("lehnt ungültige, zu niedrige, verspätete und eigene Gebote ab", () => {
    const base = {
      startCents: 1000,
      incrementCents: 100,
      endsAt: "2026-12-29T18:00:00.000Z",
      now: new Date("2026-12-29T12:00:00.000Z"),
    };
    expect(validateBidAmount({ ...base, currentBidCents: null, amountCents: 1000 })).toBeNull();
    expect(validateBidAmount({ ...base, currentBidCents: 1000, amountCents: 1100 })).toBeNull();
    expect(validateBidAmount({ ...base, currentBidCents: 1000, amountCents: 1050 })).toContain("11,00 €");
    expect(validateBidAmount({ ...base, currentBidCents: null, amountCents: 999 })).toContain("10,00 €");
    expect(validateBidAmount({ ...base, currentBidCents: null, amountCents: 1000, isSeller: true })).toContain("eigenen");
    expect(
      validateBidAmount({
        ...base,
        currentBidCents: null,
        amountCents: 1000,
        now: new Date("2026-12-29T18:00:00.000Z"),
      }),
    ).toContain("beendet");
    expect(validateBidAmount({ ...base, currentBidCents: null, amountCents: 12.5 })).toContain("Cent");
  });

  it("verlängert Auktionen in den letzten zwei Minuten um zwei Minuten", () => {
    const endsAt = "2026-12-29T18:00:00.000Z";
    const early = new Date("2026-12-29T17:50:00.000Z");
    const late = new Date("2026-12-29T17:59:30.000Z");
    expect(extendedAuctionEndsAt(endsAt, early).toISOString()).toBe(endsAt);
    expect(extendedAuctionEndsAt(endsAt, late).toISOString()).toBe("2026-12-29T18:01:30.000Z");
  });
});

describe("Status und Countdown", () => {
  it("erkennt laufende und beendete Auktionen", () => {
    const now = new Date("2026-12-29T12:00:00.000Z");
    expect(auctionPhase("2026-12-29T12:00:01.000Z", now)).toBe("live");
    expect(auctionPhase("2026-12-29T12:00:00.000Z", now)).toBe("ended");
    expect(auctionPhase(null, now)).toBe("ended");
  });

  it("formatiert die Restzeit verständlich", () => {
    const now = new Date("2026-12-29T12:00:00.000Z");
    expect(formatTimeLeft("2027-01-01T15:00:00.000Z", now)).toBe("3 T 3 Std");
    expect(formatTimeLeft("2026-12-29T14:05:00.000Z", now)).toBe("2 Std 5 Min");
    expect(formatTimeLeft("2026-12-29T12:05:09.000Z", now)).toBe("5 Min 9 Sek");
    expect(formatTimeLeft("2026-12-29T12:00:42.000Z", now)).toBe("42 Sek");
    expect(formatTimeLeft("2026-12-29T11:59:59.000Z", now)).toBe("Beendet");
  });
});

describe("Gewinner-Checkout", () => {
  const base = {
    saleType: "auction",
    endsAt: "2026-12-29T12:00:00.000Z",
    currentBidCents: 2500,
    currentBidderId: "user-1",
    soldAt: null,
    userId: "user-1",
    now: new Date("2026-12-29T12:05:00.000Z"),
  };

  it("erlaubt nur dem Höchstbieter nach Auktionsende die Zahlung", () => {
    expect(validateAuctionCheckout(base)).toBeNull();
    expect(validateAuctionCheckout({ ...base, userId: "user-2" })).toContain("Höchstbieter");
    expect(validateAuctionCheckout({ ...base, endsAt: "2026-12-29T13:00:00.000Z" })).toContain("läuft noch");
    expect(validateAuctionCheckout({ ...base, currentBidCents: null })).toContain("kein Gebot");
    expect(validateAuctionCheckout({ ...base, soldAt: "2026-12-29T12:06:00.000Z" })).toContain("bereits bezahlt");
    expect(validateAuctionCheckout({ ...base, saleType: "fixed" })).toContain("keine Auktion");
  });
});

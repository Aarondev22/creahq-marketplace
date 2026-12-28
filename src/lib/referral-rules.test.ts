import { describe, expect, it } from "vitest";
import {
  REFERRAL_REQUIRED_SALES,
  buildReferralLink,
  countQualifyingReferralSales,
  extendProExpiry,
  isQualifyingReferralSale,
  isSelfReferral,
  isValidReferralCode,
  normalizeReferralCode,
  referralFriendStatus,
  referralRewardDecision,
} from "./referral-rules";

describe("Empfehlungsprogramm", () => {
  const identity = {
    referrerId: "referrer",
    refereeId: "friend",
    referrerCardFingerprints: ["fp_referrer"],
    referrerIps: ["1.2.3.4"],
  };

  it("erkennt Selbst-Empfehlungen", () => {
    expect(isSelfReferral("a", "a")).toBe(true);
    expect(isSelfReferral("a", "b")).toBe(false);
    expect(isSelfReferral("", "b")).toBe(true);
  });

  it("baut den Einladungs-Link und validiert Codes", () => {
    expect(buildReferralLink("https://creahq.com/", "cr-ab12")).toBe("https://creahq.com/?ref=CR-AB12");
    expect(normalizeReferralCode(" cr-ab12! ")).toBe("CR-AB12");
    expect(isValidReferralCode("CR-AB12")).toBe(true);
    expect(isValidReferralCode("x")).toBe(false);
  });

  it("sperrt Selbstkäufe über User-ID, Karten-Fingerprint und IP", () => {
    const base = { orderId: "o1", sellerId: "friend", qty: 1 };
    expect(isQualifyingReferralSale({ ...base, buyerId: "stranger" }, identity)).toBe(true);
    expect(isQualifyingReferralSale({ ...base, buyerId: "friend" }, identity)).toBe(false);
    expect(isQualifyingReferralSale({ ...base, buyerId: "referrer" }, identity)).toBe(false);
    expect(isQualifyingReferralSale({ ...base, buyerId: "stranger", cardFingerprint: "fp_referrer" }, identity)).toBe(false);
    expect(isQualifyingReferralSale({ ...base, buyerId: "stranger", buyerIp: "1.2.3.4" }, identity)).toBe(false);
    expect(isQualifyingReferralSale({ ...base, buyerId: "stranger", cardFingerprint: "fp_other" }, identity)).toBe(true);
  });

  it("zählt nur echte Verkäufe des eingeladenen Freundes", () => {
    const sales = [
      { orderId: "o1", sellerId: "friend", buyerId: "a", qty: 2 },
      { orderId: "o1", sellerId: "friend", buyerId: "a", qty: 2 },
      { orderId: "o2", sellerId: "friend", buyerId: "referrer", qty: 5 },
      { orderId: "o3", sellerId: "other", buyerId: "a", qty: 5 },
      { orderId: "o4", sellerId: "friend", buyerId: "b", qty: 1 },
    ];
    expect(countQualifyingReferralSales(sales, identity)).toBe(3);
  });

  it("gibt den Bonus maximal einmal, egal ob Pro oder 10 Verkäufe zuerst", () => {
    expect(referralRewardDecision({ qualifyingSales: 0, proPurchased: false, rewardGranted: false }).eligible).toBe(false);
    expect(referralRewardDecision({ qualifyingSales: 9, proPurchased: false, rewardGranted: false }).eligible).toBe(false);
    expect(referralRewardDecision({ qualifyingSales: 10, proPurchased: false, rewardGranted: false })).toEqual({
      eligible: true,
      reason: "sales",
    });
    expect(referralRewardDecision({ qualifyingSales: 0, proPurchased: true, rewardGranted: false })).toEqual({
      eligible: true,
      reason: "pro",
    });
    expect(referralRewardDecision({ qualifyingSales: 12, proPurchased: true, rewardGranted: true })).toEqual({
      eligible: false,
      reason: null,
    });
    expect(REFERRAL_REQUIRED_SALES).toBe(10);
  });

  it("zeigt den Freundes-Status im Dashboard", () => {
    expect(referralFriendStatus({ rewardGranted: false, proPurchased: false, qualifyingSales: 0 })).toBe("Angemeldet");
    expect(referralFriendStatus({ rewardGranted: false, proPurchased: false, qualifyingSales: 4 })).toBe("4/10 Verkäufe");
    expect(referralFriendStatus({ rewardGranted: true, rewardReason: "pro", proPurchased: true, qualifyingSales: 0 })).toBe(
      "Pro aktiv – Bonus gutgeschrieben",
    );
  });

  it("verlängert die Pro-Laufzeit um 30 Tage", () => {
    const now = new Date("2026-12-27T00:00:00.000Z");
    expect(extendProExpiry(null, now)).toBe("2027-01-26T00:00:00.000Z");
    expect(extendProExpiry("2027-01-10T00:00:00.000Z", now)).toBe("2027-02-09T00:00:00.000Z");
  });
});

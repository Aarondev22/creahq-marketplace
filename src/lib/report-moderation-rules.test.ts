import { describe, expect, it } from "vitest";
import {
  INSULT_WARNING_LIMIT,
  SHOP_WARNING_HOURS,
  decideReportEnforcement,
  evaluateShopWarning,
  planInsultWarning,
  shopContentFingerprint,
  shopWarningDeadline,
} from "./report-moderation-rules";

describe("KI-Entscheidung für Meldungen", () => {
  it("schließt nur eindeutig unbegründete Meldungen", () => {
    expect(decideReportEnforcement("dismiss", { targetType: "listing", reason: "copyright" })).toEqual({
      action: "dismiss",
      requestedBlock: false,
    });
  });

  it("sperrt und löscht verbotene Produkte sofort", () => {
    expect(decideReportEnforcement("forbidden_product", { targetType: "listing", reason: "illegal_goods" })).toEqual({
      action: "block_and_delete_listing",
      requestedBlock: true,
    });
    expect(decideReportEnforcement("block_listing", { targetType: "listing", reason: "sexual_content" })).toEqual({
      action: "block_and_delete_listing",
      requestedBlock: true,
    });
  });

  it("löscht Produkte bei anderen Gründen wie Urheberrecht nicht automatisch", () => {
    expect(decideReportEnforcement("block_listing", { targetType: "listing", reason: "copyright" })).toEqual({
      action: "manual",
      requestedBlock: true,
    });
    expect(decideReportEnforcement("forbidden_product", { targetType: "listing", reason: "copyright" })).toEqual({
      action: "manual",
      requestedBlock: false,
    });
  });

  it("erlaubt das Löschen nur bei Produkt-Ziel und verbotenem Grund", () => {
    expect(decideReportEnforcement("forbidden_product", { targetType: "shop", reason: "illegal_goods" }).action).toBe(
      "manual",
    );
  });

  it("warnt Shops mit 24 Stunden Frist", () => {
    expect(decideReportEnforcement("shop_violation", { targetType: "shop", reason: "hate_or_abuse" })).toEqual({
      action: "warn_shop",
      deadlineHours: SHOP_WARNING_HOURS,
    });
    expect(decideReportEnforcement("shop_violation", { targetType: "listing", reason: "hate_or_abuse" }).action).toBe(
      "manual",
    );
  });

  it("verwarnt bei Beleidigungen ohne Frist", () => {
    expect(decideReportEnforcement("insult", { targetType: "shop", reason: "hate_or_abuse" })).toEqual({
      action: "warn_insult",
      warningLimit: INSULT_WARNING_LIMIT,
    });
  });

  it("behandelt unklare oder unbekannte Antworten als manuelle Prüfung", () => {
    expect(decideReportEnforcement("escalate", { targetType: "listing", reason: "copyright" })).toEqual({
      action: "manual",
      requestedBlock: false,
    });
    expect(decideReportEnforcement("delete_everything", { targetType: "listing", reason: "illegal_goods" }).action).toBe(
      "manual",
    );
    expect(decideReportEnforcement(undefined, {}).action).toBe("manual");
  });
});

describe("Beleidigungs-Verwarnungen", () => {
  it("warnt beim ersten und zweiten Mal, sperrt beim dritten Mal", () => {
    expect(planInsultWarning(0)).toEqual({ action: "warn", warningNumber: 1 });
    expect(planInsultWarning(1)).toEqual({ action: "warn", warningNumber: 2 });
    expect(planInsultWarning(2)).toEqual({ action: "block", warningNumber: 3 });
    expect(planInsultWarning(5)).toEqual({ action: "block", warningNumber: 6 });
  });
});

describe("Shop-Warnung mit 24 Stunden Frist", () => {
  it("setzt die Frist auf 24 Stunden nach dem Start", () => {
    const base = new Date("2026-06-01T10:00:00.000Z");
    expect(shopWarningDeadline(base)).toBe("2026-06-02T10:00:00.000Z");
  });

  it("bildet einen stabilen Fingerabdruck unabhängig von der Schlüssel-Reihenfolge", () => {
    const a = shopContentFingerprint({ display_name: "Shop", bio: "Hallo", shop_theme: { a: 1, b: 2 } });
    const b = shopContentFingerprint({ shop_theme: { b: 2, a: 1 }, bio: "Hallo", display_name: "Shop" });
    const c = shopContentFingerprint({ display_name: "Shop", bio: "Geändert", shop_theme: { a: 1, b: 2 } });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("prüft abgelaufene Warnungen: geändert -> erledigt, unverändert -> Sperre", () => {
    const deadline = "2026-06-02T10:00:00.000Z";
    const now = Date.parse("2026-06-02T10:00:01.000Z");
    expect(evaluateShopWarning({ contentHash: "abc", currentHash: "abc", deadlineAt: deadline, now: now - 2000 })).toBe(
      "pending",
    );
    expect(evaluateShopWarning({ contentHash: "abc", currentHash: "abc", deadlineAt: deadline, now })).toBe("block");
    expect(evaluateShopWarning({ contentHash: "abc", currentHash: "def", deadlineAt: deadline, now })).toBe("resolved");
    expect(evaluateShopWarning({ contentHash: "abc", currentHash: null, deadlineAt: deadline, now })).toBe("resolved");
  });
});

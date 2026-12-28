import { describe, expect, it } from "vitest";
import {
  DELETE_AFTER_PAUSE_DAYS,
  DELETE_ELIGIBLE_DAYS,
  DELETE_WARN_DAYS,
  FINAL_DELETE_WARN_DAYS,
  INACTIVITY_PAUSE_DAYS,
  INACTIVITY_WARN_DAYS,
  SHOP_CODE_DELETE_AFTER_PAUSE_DAYS,
  evaluateListingLifecycle,
  evaluateShopCodeLifecycle,
  inactivityReference,
  pauseReasonForStage,
} from "./lifecycle-rules";

const BASE = Date.parse("2026-01-01T00:00:00.000Z");
const at = (days: number) => new Date(BASE + days * 86_400_000).toISOString();

describe("Lebenszyklus-Konstanten", () => {
  it("halten die geforderten Fristen ein", () => {
    expect(INACTIVITY_WARN_DAYS).toBe(60);
    expect(INACTIVITY_PAUSE_DAYS).toBe(90);
    expect(DELETE_AFTER_PAUSE_DAYS).toBe(15);
    expect(FINAL_DELETE_WARN_DAYS).toBe(5);
    expect(SHOP_CODE_DELETE_AFTER_PAUSE_DAYS).toBe(90);
    expect(DELETE_WARN_DAYS).toBe(100);
    expect(DELETE_ELIGIBLE_DAYS).toBe(105);
  });
});

describe("evaluateListingLifecycle", () => {
  it("bleibt vor Tag 60 aktiv", () => {
    expect(evaluateListingLifecycle({ salesCount: 0, lastActivityAt: at(0), now: at(59) }).stage).toBe("active");
  });

  it("warnt ab Tag 60 ohne Verkauf", () => {
    const result = evaluateListingLifecycle({ salesCount: 0, lastActivityAt: at(0), now: at(60) });
    expect(result.stage).toBe("warn_60d");
    expect(result.warning).toBe("warn_60d");
    expect(result.canAutoDelete).toBe(false);
  });

  it("pausiert ab Tag 90 und warnt 5 Tage vor Löschung", () => {
    const paused = evaluateListingLifecycle({ salesCount: 0, lastActivityAt: at(0), now: at(90) });
    expect(paused.stage).toBe("paused_inactive");
    expect(paused.shouldPause).toBe(true);
    expect(paused.canAutoDelete).toBe(false);

    const warn = evaluateListingLifecycle({ salesCount: 0, lastActivityAt: at(0), now: at(100) });
    expect(warn.stage).toBe("warn_delete_5d");
    expect(warn.warning).toBe("warn_delete_5d");
    expect(warn.daysUntilDelete).toBe(5);
    expect(warn.canAutoDelete).toBe(false);
  });

  it("gibt unverkaufte Produkte ab Tag 105 zur Löschung frei", () => {
    const result = evaluateListingLifecycle({ salesCount: 0, lastActivityAt: at(0), now: at(105) });
    expect(result.stage).toBe("eligible_for_delete");
    expect(result.canAutoDelete).toBe(true);
  });

  it("löscht Produkte mit mindestens einem Verkauf niemals automatisch", () => {
    for (const day of [60, 90, 100, 105, 500]) {
      const result = evaluateListingLifecycle({ salesCount: 1, lastActivityAt: at(0), now: at(day) });
      expect(result.canAutoDelete).toBe(false);
      expect(result.stage).not.toBe("eligible_for_delete");
    }
    const late = evaluateListingLifecycle({ salesCount: 3, lastActivityAt: at(0), now: at(400) });
    expect(late.stage).toBe("paused_inactive");
  });

  it("pausiert nur, wenn das Produkt noch online ist", () => {
    const online = evaluateListingLifecycle({ salesCount: 0, lastActivityAt: at(0), now: at(90), status: "published" });
    expect(online.shouldPause).toBe(true);
    const draft = evaluateListingLifecycle({ salesCount: 0, lastActivityAt: at(0), now: at(90), status: "draft" });
    expect(draft.shouldPause).toBe(false);
  });

  it("setzt den Zeitpunkt über Aktivität zurück", () => {
    expect(inactivityReference({ createdAt: at(0), lifecycleResetAt: at(200) })).toBe(BASE + 200 * 86_400_000);
    expect(inactivityReference({ createdAt: at(0), lastSaleAt: at(50), lifecycleResetAt: at(20) })).toBe(
      BASE + 50 * 86_400_000,
    );
    expect(pauseReasonForStage("warn_60d")).toBeNull();
    expect(pauseReasonForStage("paused_inactive")).toBe("inactivity");
  });
});

describe("evaluateShopCodeLifecycle", () => {
  it("ist bei aktivem Pro aktiv", () => {
    expect(evaluateShopCodeLifecycle({ isPro: true, hasCode: true }).stage).toBe("active");
  });

  it("pausiert nach Pro-Ende und löscht erst nach 90 Tagen", () => {
    const paused = evaluateShopCodeLifecycle({ isPro: false, shopCodePausedAt: at(0), now: at(10), hasCode: true });
    expect(paused.stage).toBe("paused");
    expect(paused.canDelete).toBe(false);
    expect(paused.pausedSince).toBe(at(0));

    const warn = evaluateShopCodeLifecycle({ isPro: false, shopCodePausedAt: at(0), now: at(85) });
    expect(warn.stage).toBe("warn_delete_5d");
    expect(warn.warning).toBe("warn_delete_5d");
    expect(warn.canDelete).toBe(false);

    const eligible = evaluateShopCodeLifecycle({ isPro: false, shopCodePausedAt: at(0), now: at(90) });
    expect(eligible.stage).toBe("eligible_for_delete");
    expect(eligible.canDelete).toBe(true);
  });

  it("nutzt pro_expires_at als Pause-Beginn, wenn kein paused_at gesetzt ist", () => {
    const result = evaluateShopCodeLifecycle({ isPro: false, proExpiresAt: at(5), now: at(20), hasCode: true });
    expect(result.pausedSince).toBe(at(5));
    expect(result.daysPaused).toBe(15);
  });

  it("gibt ohne bekannten Pause-Zeitpunkt nichts zur Löschung frei", () => {
    const result = evaluateShopCodeLifecycle({ isPro: false, hasCode: true, now: at(500) });
    expect(result.stage).toBe("none");
    expect(result.canDelete).toBe(false);
  });
});

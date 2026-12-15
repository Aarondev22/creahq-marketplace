import { describe, expect, it } from "vitest";
import {
  DEFAULT_HERO_SLIDES,
  effectiveModerationMode,
  maskApiKey,
  safeSlideUrl,
  sanitizeHeroSlides,
  visibleHeroSlides,
} from "./hero-slides";

describe("hero slides", () => {
  it("accepts internal paths and https urls only", () => {
    expect(safeSlideUrl("/browse?cat=graphics")).toBe("/browse?cat=graphics");
    expect(safeSlideUrl("https://example.com/a.png")).toBe("https://example.com/a.png");
    expect(safeSlideUrl("javascript:alert(1)")).toBe("");
    expect(safeSlideUrl("//evil.com")).toBe("");
    expect(safeSlideUrl("http://example.com")).toBe("");
  });

  it("drops invalid slides and clamps text", () => {
    const slides = sanitizeHeroSlides([
      { title: "Ok", href: "/pro", teaser: "x".repeat(300), type: "nope" },
      { title: "", href: "/pro" },
      { title: "Bad link", href: "javascript:void(0)" },
    ]);
    expect(slides).toHaveLength(1);
    expect(slides[0].teaser).toHaveLength(140);
    expect(slides[0].type).toBe("product");
  });

  it("falls back to default slides when nothing is active", () => {
    expect(visibleHeroSlides(null)).toEqual(DEFAULT_HERO_SLIDES);
    expect(visibleHeroSlides([{ title: "Off", href: "/pro", active: false }])).toEqual(DEFAULT_HERO_SLIDES);
    expect(visibleHeroSlides([{ title: "On", href: "/pro" }])).toHaveLength(1);
  });

  it("only runs autopilot when a key exists", () => {
    expect(effectiveModerationMode("ai_autopilot", false)).toBe("manual");
    expect(effectiveModerationMode("ai_autopilot", true)).toBe("ai_autopilot");
    expect(effectiveModerationMode("whatever", true)).toBe("manual");
  });

  it("never reveals the full key", () => {
    expect(maskApiKey("sk-abcdefghijklmnop")).toBe("sk-••••mnop");
    expect(maskApiKey(null)).toBeNull();
  });
});

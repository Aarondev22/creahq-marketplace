import { describe, expect, it } from "vitest";
import {
  addRecentSearch,
  compareByPopularity,
  rankSearchItems,
  searchDropdownState,
  SEARCH_POPULAR_FALLBACK,
  stemToken,
} from "./search-rules";
import { selectRelated } from "./related-rules";
import { buildSandboxDoc, isAllowedShopMediaUrl, sanitizeShopCss } from "./shopCode";
import { directPublishState, isPublicListing } from "./visibility-rules";
import {
  HERO_SLIDE_TEMPLATES,
  HERO_SLIDE_TYPES,
  SHOWCASE_STEPS,
  sanitizeHeroSlide,
  showcaseFlowFor,
  showcaseStepsFor,
  slideTemplateBackground,
  slideTextColor,
} from "./hero-slides";
import { parseTipInputCents, validateTipCents } from "./fees";

describe("Suche", () => {
  const products = [
    { id: "1", title: "Blender Asset Pack", description: "Szenen für Blender", category: "Blender Assets", tags: ["3d"], sellerHandle: "mara" },
    { id: "2", title: "Notion Template", description: null, category: "Vorlagen", tags: ["notion"], sellerHandle: "jonas" },
    { id: "3", title: "3D-Modell Drache", description: null, category: "3D-Modelle", tags: ["3d"], sellerHandle: "mara" },
  ];

  it("zeigt bei leerem Feld letzte Suchen (max 5) und beliebte Begriffe (max 5)", () => {
    const state = searchDropdownState("", ["a", "b", "c", "d", "e", "f"], [...SEARCH_POPULAR_FALLBACK, "extra"], [{ id: "x" }]);
    expect(state.mode).toBe("empty");
    expect(state.recent).toHaveLength(5);
    expect(state.popular).toHaveLength(5);
    expect(state.results).toEqual([]);
  });

  it("blendet bei aktiver Suche die Startbereiche aus und liefert höchstens 10 Treffer", () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ id: String(i), title: `Blender Asset ${i}` }));
    const state = searchDropdownState("blender", ["alt"], ["pop"], many);
    expect(state.mode).toBe("active");
    expect(state.recent).toEqual([]);
    expect(state.popular).toEqual([]);
    expect(state.results).toHaveLength(10);
  });

  it("findet Treffer über Titel, Beschreibung, Tags, Kategorie, Creator und Singular/Plural", () => {
    expect(rankSearchItems(products, "templates").map((p) => p.id)).toEqual(["2"]);
    expect(rankSearchItems(products, "drache").map((p) => p.id)).toEqual(["3"]);
    expect(rankSearchItems(products, "mara").map((p) => p.id)).toEqual(["1", "3"]);
    expect(rankSearchItems(products, "szenen").map((p) => p.id)).toEqual(["1"]);
    expect(stemToken("Wallpaper")).toBe("wallpap");
    expect(stemToken("Assets")).toBe("asset");
  });

  it("ignoriert Beschreibungen unter 3 Zeichen und matcht Einzelbuchstaben nur am Wortanfang", () => {
    const items = [
      { id: "a", title: "Schwanzflosse", description: "Wasser", category: "Grafik", tags: ["flosse"], sellerHandle: "mara" },
      { id: "b", title: "Wald", description: "wichtig", category: "Foto", tags: ["warm"], sellerHandle: "jonas" },
    ];
    expect(rankSearchItems(items, "w").map((x) => x.id)).toEqual(["b"]);
    const descOnly = [{ id: "c", title: "Blatt", description: "Wasser", category: "Foto", tags: ["gruen"], sellerHandle: "karo" }];
    expect(rankSearchItems(descOnly, "wa")).toEqual([]);
    expect(rankSearchItems(descOnly, "was").map((x) => x.id)).toEqual(["c"]);
  });

  it("sortiert nach Beliebtheit absteigend nach favorites_count", () => {
    const items = [
      { id: "a", favorites_count: 2 },
      { id: "b", favorites_count: 9 },
      { id: "c", favorites_count: null },
      { id: "d" },
    ];
    expect([...items].sort(compareByPopularity).map((item) => item.id)).toEqual(["b", "a", "c", "d"]);
  });

  it("speichert echte letzte Suchen ohne Duplikate auf maximal 5", () => {
    let list = addRecentSearch([], "Blender");
    list = addRecentSearch(list, "Notion");
    list = addRecentSearch(list, "blender");
    expect(list).toEqual(["blender", "Notion"]);
    for (let i = 0; i < 10; i++) list = addRecentSearch(list, `begriff ${i}`);
    expect(list).toHaveLength(5);
  });
});

describe("Ähnliche Produkte", () => {
  it("schließt aktuelles Listing und Produkte aus dem Shop aus", () => {
    const fromShop: { id: string; seller_id: string; title: string; category: string; tags: string[] }[] = [
      { id: "shop1", seller_id: "s1", title: "Shop Produkt", category: "c", tags: [] },
      { id: "current", seller_id: "s1", title: "Current", category: "c", tags: [] },
    ];
    const pool: { id: string; seller_id: string; title: string; category: string; tags: string[]; created_at?: string }[] = [
      { id: "current", seller_id: "s1", title: "Current", category: "c", tags: [] },
      { id: "shop1", seller_id: "s1", title: "Shop Produkt", category: "c", tags: [] },
      { id: "cat", seller_id: "s2", title: "Anderes", category: "c", tags: [], created_at: "2026-01-01" },
      { id: "tag", seller_id: "s3", title: "Tag Treffer", category: "x", tags: ["fantasy"], created_at: "2026-01-02" },
      { id: "title", seller_id: "s4", title: "Drache Blender", category: "x", tags: [], created_at: "2026-01-03" },
    ];
    const result = selectRelated({
      currentId: "current",
      sellerId: "s1",
      currentTitle: "Drache Blender",
      currentCategory: "c",
      currentTags: ["fantasy"],
      fromShop,
      pool,
      limit: 4,
    });
    expect(result.fromShop.map((x) => x.id)).toEqual(["shop1"]);
    expect(result.similar.map((x) => x.id)).toEqual(["cat", "title", "tag"]);
    expect(result.similar.some((x) => x.id === "current" || x.id === "shop1")).toBe(false);
  });
});

describe("Shop-CSS-Schutz", () => {
  it("scopet Regeln auf die Shop-Inhaltsfläche", () => {
    const css = sanitizeShopCss("h2 { color: red; } .card { padding: 4px; }");
    expect(css).toContain(".shop-custom-canvas h2");
    expect(css).toContain(".shop-custom-canvas .card");
  });

  it("entfernt body-, html- und *-Regeln sowie fixed, sticky und hohe z-index-Werte", () => {
    const css = sanitizeShopCss("body { background: red; } html { color: blue; } * { margin: 0; } .box { position: fixed; top: 0; z-index: 9999; color: green; }");
    expect(css).not.toContain("body");
    expect(css).not.toContain("html");
    expect(css).not.toContain("*");
    expect(css).not.toMatch(/position\s*:\s*fixed/);
    expect(css).not.toContain("z-index");
    expect(css).toContain(".shop-custom-canvas .box");
    expect(css).toContain("color: green");
  });

  it("entfernt Deklarationen, die Inhalte unsichtbar machen oder überdecken", () => {
    const css = sanitizeShopCss(
      ".imprint { display: none; } .buy { visibility: hidden; opacity: 0; } .head { opacity: 0.5; pointer-events: none; } .box { position: sticky; inset: 0; color: red; }",
    );
    expect(css).not.toContain("display: none");
    expect(css).not.toContain("visibility: hidden");
    expect(css).not.toMatch(/opacity\s*:\s*0\s*[;}]/);
    expect(css).not.toContain("pointer-events: none");
    expect(css).not.toContain("position: sticky");
    expect(css).not.toContain("inset: 0");
    expect(css).toContain("opacity: 0.5");
    expect(css).toContain("color: red");
  });

  it("baut ein Dokument mit sicherer Canvas-Struktur und reduziert Animationen", () => {
    const doc = buildSandboxDoc('<section class="hero">Hallo</section>', ".hero{animation:x 1s}");
    expect(doc).toContain('<main data-shop-canvas="true" class="shop-custom-canvas">');
    expect(doc).toContain("prefers-reduced-motion");
    expect(doc).toContain(".shop-custom-canvas .hero");
    expect(doc).not.toMatch(/<script/i);
    expect(doc).not.toContain("allow-scripts");
    expect(doc).not.toContain("allow-same-origin");
    expect(doc).not.toContain("allow-top-navigation");
  });

  it("entfernt versteckte CSS-Tricks wie clip-path und scale(0)", () => {
    const css = sanitizeShopCss(
      ".imprint { clip-path: inset(50%); transform: scale(0); color: red; } .imprint:after { transform: scale(0.5); }",
    );
    expect(css).not.toContain("clip-path");
    expect(css).not.toContain("scale(0)");
    expect(css).toContain("color: red");
    expect(css).toContain("scale(0.5)");
  });

  it("blockiert externe Medien-URLs und erlaubt nur eigene Quellen", () => {
    expect(isAllowedShopMediaUrl("/bilder/shop.png")).toBe(true);
    expect(isAllowedShopMediaUrl("data:image/png;base64,AAAA")).toBe(true);
    expect(isAllowedShopMediaUrl("https://tracker.example/pixel.png")).toBe(false);
    expect(isAllowedShopMediaUrl("//tracker.example/pixel.png")).toBe(false);
    expect(isAllowedShopMediaUrl("data:image/svg+xml;base64,AAAA")).toBe(false);
    expect(isAllowedShopMediaUrl("https://abc.supabase.co/storage/v1/object/public/listing-covers/a.png", ["https://abc.supabase.co"])).toBe(true);
    expect(isAllowedShopMediaUrl("https://abc.supabase.co/other/a.png", ["https://abc.supabase.co"])).toBe(false);

    const html = '<img src="https://tracker.example/p.png" alt="Fremd"><img src="/lokal.png" alt="Lokal">';
    const css = '.box { background: url(https://tracker.example/bg.png); } .ok { background: url("data:image/png;base64,AAAA"); }';
    const doc = buildSandboxDoc(html, css, { allowedImageOrigins: ["https://abc.supabase.co"] });
    expect(doc).not.toContain("tracker.example");
    expect(doc).toContain("img-src 'self' data: https://abc.supabase.co");
    expect(doc).not.toMatch(/img-src[^;]*\shttps:\s/);
    expect(doc).toContain('src="/lokal.png"');
    expect(doc).toContain("data-blocked-media=\"true\"");
    expect(doc).toContain('url("data:image/png;base64,AAAA")');
  });
});

describe("Sofort-Veröffentlichung und Gratis-Produkte", () => {
  it("erstellt gültige digitale Produkte direkt veröffentlicht und freigegeben", () => {
    expect(directPublishState()).toEqual({ status: "published", moderation_status: "approved", moderation_note: null });
    expect(isPublicListing({ status: "published", moderation_status: "approved", kind: "digital" })).toBe(true);
    expect(isPublicListing({ status: "published", moderation_status: "pending", kind: "digital" })).toBe(false);
  });

  it("lehnt Trinkgeld unter 2 € ab und erlaubt 0 €", () => {
    expect(validateTipCents(0)).toBeNull();
    expect(validateTipCents(100)).not.toBeNull();
    expect(validateTipCents(200)).toBeNull();
    expect(validateTipCents(-1)).not.toBeNull();
  });

  it("liest Trinkgeld-Eingaben in Cent und lehnt ungültige Werte ab", () => {
    expect(parseTipInputCents("5")).toBe(500);
    expect(parseTipInputCents("5,5")).toBe(550);
    expect(parseTipInputCents("2.00")).toBe(200);
    expect(parseTipInputCents("2,555")).toBeNull();
    expect(parseTipInputCents("abc")).toBeNull();
    expect(parseTipInputCents("")).toBeNull();
  });
});

describe("Schaufenster-Slides", () => {
  it("übernimmt Patch-Note-Daten und Vorlage sauber", () => {
    const slide = sanitizeHeroSlide({
      id: "patch-1",
      type: "patch_note",
      title: "Update",
      badge: "v0.9.4",
      href: "/patch-notes#patch-1",
      template: "blueprint",
      patchVersion: "v0.9.4",
      patchDate: "2026-12-20",
      patchChanges: ["Neue Suche", "Sofort online"],
    }, 0);
    expect(slide?.patchVersion).toBe("v0.9.4");
    expect(slide?.patchDate).toBe("2026-12-20");
    expect(slide?.patchChanges).toEqual(["Neue Suche", "Sofort online"]);
    expect(slide?.template).toBe("blueprint");
    expect(slideTemplateBackground("pro_gold")).toContain("linear-gradient");
  });

  it("übernimmt nur sichere Hex-Farben und wählt lesbare Schrift", () => {
    const light = sanitizeHeroSlide({ id: "c1", type: "promo", title: "Hallo", href: "/browse", bgColor: "#FFEEDD", textColor: "red" }, 0);
    expect(light?.bgColor).toBe("#ffeedd");
    expect(light?.textColor).toBe("");
    expect(slideTextColor(light!)).toBe("#0f172a");
    const dark = sanitizeHeroSlide({ id: "c2", type: "promo", title: "Hallo", href: "/browse", bgColor: "#0d1117", textColor: "#fde68a" }, 1);
    expect(dark?.bgColor).toBe("#0d1117");
    expect(slideTextColor(dark!)).toBe("#fde68a");
  });

  it("übernimmt Layout, helle Vorlagen und 16 Hintergründe", () => {
    const centered = sanitizeHeroSlide({ id: "l1", type: "promo", title: "Hallo", href: "/browse", layout: "center" }, 0);
    expect(centered?.layout).toBe("center");
    const fallback = sanitizeHeroSlide({ id: "l2", type: "promo", title: "Hallo", href: "/browse", layout: "kaputt" }, 1);
    expect(fallback?.layout).toBe("bottom_left");
    const light = sanitizeHeroSlide({ id: "l3", type: "promo", title: "Hallo", href: "/browse", template: "mono_light" }, 2);
    expect(slideTextColor(light!)).toBe("#0f172a");
    expect(HERO_SLIDE_TEMPLATES).toHaveLength(16);
  });

  it("blendet im Baukasten nur passende Optionen je Slide-Typ ein", () => {
    expect(showcaseFlowFor("product")).toMatchObject({ background: false, product: true, shop: false, patch: false, video: false, image: false, link: false });
    expect(showcaseFlowFor("shop")).toMatchObject({ background: false, product: false, shop: true, patch: false, image: false, link: false });
    expect(showcaseFlowFor("patch_note")).toMatchObject({ background: true, product: false, shop: false, patch: true, image: true, link: true });
    expect(showcaseFlowFor("promo")).toMatchObject({ background: true, product: false, shop: false, image: true, link: true });
    expect(showcaseFlowFor("video")).toMatchObject({ image: true, link: true });
    expect(showcaseFlowFor("video")).toMatchObject({ background: false, product: false, patch: false, video: true });
    expect(showcaseFlowFor("deco")).toMatchObject({ background: false, product: false, shop: false });
    expect(HERO_SLIDE_TYPES.every((type) => type.hint.length > 0)).toBe(true);
    expect(SHOWCASE_STEPS.map((step) => step.label)).toEqual(["Kategorie", "Hintergrund", "Layout", "Inhalt"]);
    expect(showcaseStepsFor("product").map((step) => step.label)).toEqual(["Kategorie", "Inhalt", "Layout"]);
    expect(showcaseStepsFor("shop").map((step) => step.label)).toEqual(["Kategorie", "Inhalt", "Layout"]);
    expect(showcaseStepsFor("patch_note").map((step) => step.label)).toEqual(["Kategorie", "Inhalt", "Hintergrund", "Layout"]);
    expect(showcaseStepsFor("promo").map((step) => step.label)).toEqual(["Kategorie", "Hintergrund", "Layout", "Inhalt"]);
    expect(showcaseStepsFor("video").map((step) => step.label)).toEqual(["Kategorie", "Layout", "Inhalt"]);
  });
});

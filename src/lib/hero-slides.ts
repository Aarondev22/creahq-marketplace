export type HeroSlideType =
  | "product"
  | "shop"
  | "patch_note"
  | "promo"
  | "deco"
  | "video"
  | "pro_product"
  | "new"
  | "sponsor";

export type HeroSlide = {
  id: string;
  type: HeroSlideType;
  badge: string;
  title: string;
  teaser: string;
  imageUrl: string;
  videoUrl: string;
  ctaLabel: string;
  href: string;
  active: boolean;
};

export const HERO_SLIDE_TYPES: { value: HeroSlideType; label: string }[] = [
  { value: "product", label: "Produkt-Empfehlung" },
  { value: "pro_product", label: "Pro-Produkt" },
  { value: "new", label: "Neuheit" },
  { value: "shop", label: "Shop im Rampenlicht" },
  { value: "patch_note", label: "Patch-Note / Update" },
  { value: "promo", label: "Werbung / Aktion" },
  { value: "sponsor", label: "Sponsor / Werbung" },
  { value: "deco", label: "Deko-Bild" },
  { value: "video", label: "Video-Slide" },
];

/** Slide-Typen, die automatisch aus einem Produkt befüllt werden können. */
export const PRODUCT_SLIDE_TYPES: HeroSlideType[] = ["product", "pro_product", "new"];

/** Slide-Typen, die automatisch aus einem Shop befüllt werden können. */
export const SHOP_SLIDE_TYPES: HeroSlideType[] = ["shop"];

export const HERO_SLIDE_LIMITS = { slides: 24, badge: 24, title: 80, teaser: 140, ctaLabel: 28, url: 2048 } as const;

export const DEFAULT_HERO_SLIDES: HeroSlide[] = [
  {
    id: "default-pro",
    type: "patch_note",
    badge: "PATCH-NOTES",
    title: "CreaHQ Pro & Shop-Studio sind live",
    teaser: "Eigenes Shop-Design, Spotlight-Platzierung und neue Verkaufs-Statistiken für deinen Creator-Shop.",
    imageUrl: "/hero/slide-pro.png",
    videoUrl: "",
    ctaLabel: "Update lesen",
    href: "/pro",
    active: true,
  },
  {
    id: "default-assets",
    type: "product",
    badge: "BESTSELLER",
    title: "Digitale Creator-Assets",
    teaser: "Presets, Vorlagen, 3D-Druckdateien und Audio von echten Creatorn — sofort downloadbar.",
    imageUrl: "/hero/slide-assets.png",
    videoUrl: "",
    ctaLabel: "Jetzt ansehen",
    href: "/browse",
    active: true,
  },
  {
    id: "default-community",
    type: "promo",
    badge: "COMMUNITY",
    title: "Instant Downloads, echte Menschen",
    teaser: "Stöbere durch alle Kategorien und unterstütze Creator direkt mit jedem Kauf.",
    imageUrl: "/hero/slide-community.png",
    videoUrl: "",
    ctaLabel: "Kategorien entdecken",
    href: "/kategorien",
    active: true,
  },
];

function clean(value: unknown, max: number) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** Erlaubt nur interne Pfade ("/…", nicht "//…") oder https-URLs. */
export function safeSlideUrl(value: unknown): string {
  const url = clean(value, HERO_SLIDE_LIMITS.url);
  if (!url) return "";
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

export function sanitizeHeroSlide(input: unknown, index: number): HeroSlide | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const title = clean(raw.title, HERO_SLIDE_LIMITS.title);
  const href = safeSlideUrl(raw.href);
  if (!title || !href) return null;
  const type = HERO_SLIDE_TYPES.some((t) => t.value === raw.type) ? (raw.type as HeroSlideType) : "product";
  const id = clean(raw.id, 64).replace(/[^a-zA-Z0-9_-]/g, "") || `slide-${index + 1}`;
  return {
    id,
    type,
    badge: clean(raw.badge, HERO_SLIDE_LIMITS.badge).toUpperCase(),
    title,
    teaser: clean(raw.teaser, HERO_SLIDE_LIMITS.teaser),
    imageUrl: safeSlideUrl(raw.imageUrl),
    videoUrl: type === "video" ? safeSlideUrl(raw.videoUrl) : "",
    ctaLabel: clean(raw.ctaLabel, HERO_SLIDE_LIMITS.ctaLabel) || "Ansehen",
    href,
    active: raw.active !== false,
  };
}

export function sanitizeHeroSlides(input: unknown): HeroSlide[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const result: HeroSlide[] = [];
  input.slice(0, HERO_SLIDE_LIMITS.slides).forEach((item, index) => {
    const slide = sanitizeHeroSlide(item, index);
    if (!slide) return;
    if (seen.has(slide.id)) slide.id = `${slide.id}-${index + 1}`;
    seen.add(slide.id);
    result.push(slide);
  });
  return result;
}

/** Aktive gespeicherte Slides – oder die Standard-Slides, wenn nichts Aktives hinterlegt ist. */
export function visibleHeroSlides(stored: unknown): HeroSlide[] {
  const active = sanitizeHeroSlides(stored).filter((s) => s.active);
  return active.length > 0 ? active : DEFAULT_HERO_SLIDES;
}

export type ModerationMode = "manual" | "ai_autopilot";

/** Autopilot greift nur mit hinterlegtem Key – sonst bleibt alles sicher manuell. */
export function effectiveModerationMode(mode: unknown, hasApiKey: boolean): ModerationMode {
  return mode === "ai_autopilot" && hasApiKey ? "ai_autopilot" : "manual";
}

export function maskApiKey(key: string | null | undefined): string | null {
  if (!key) return null;
  return key.length <= 8 ? "••••" : `${key.slice(0, 3)}••••${key.slice(-4)}`;
}

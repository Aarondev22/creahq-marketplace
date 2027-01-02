export type HeroSlideType =
  | "product"
  | "shop"
  | "patch_note"
  | "pro_offer"
  | "promo"
  | "free_post"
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
  template: string;
  /** Eigene Hintergrundfarbe (#rrggbb). Leer = Design-Vorlage. */
  bgColor: string;
  /** Eigene Textfarbe (#rrggbb). Leer = automatisch lesbar. */
  textColor: string;
  /** Position des Textblocks im Slide. */
  layout: SlideLayout;
  patchVersion: string;
  patchDate: string;
  patchChanges: string[];
};

export type SlideLayout = "bottom_left" | "bottom_center" | "center" | "top_left";

export const SLIDE_LAYOUTS: { value: SlideLayout; label: string }[] = [
  { value: "bottom_left", label: "Unten links" },
  { value: "bottom_center", label: "Unten mittig" },
  { value: "center", label: "Mittig" },
  { value: "top_left", label: "Oben links" },
];

/** Nur bekannte Layout-Werte übernehmen. */
export function safeSlideLayout(value: unknown): SlideLayout {
  return SLIDE_LAYOUTS.some((layout) => layout.value === value) ? (value as SlideLayout) : "bottom_left";
}

export const HERO_SLIDE_TYPES: { value: HeroSlideType; label: string; hint: string }[] = [
  { value: "product", label: "Produkt-Spotlight", hint: "Ein Produkt in den Mittelpunkt stellen." },
  { value: "pro_product", label: "Pro-Produkt", hint: "Ein Produkt mit Pro-Hinweis zeigen." },
  { value: "new", label: "Neuheit", hint: "Ein neues Produkt vorstellen." },
  { value: "shop", label: "Shop-Vorstellung", hint: "Einen Creator-Shop vorstellen." },
  { value: "patch_note", label: "Patch Notes / Update", hint: "Update mit Version, Datum und Punkten." },
  { value: "pro_offer", label: "Pro-Angebot", hint: "Einen Pro-Vorteil bewerben." },
  { value: "promo", label: "Werbung / Kampagne", hint: "Eine Aktion oder Kampagne zeigen." },
  { value: "free_post", label: "Freier Beitrag", hint: "Eigener Text mit Bild und Link." },
  { value: "sponsor", label: "Sponsor / Werbung", hint: "Gesponserten Beitrag zeigen." },
  { value: "deco", label: "Deko-Bild", hint: "Nur ein Bild, ohne Hintergrund." },
  { value: "video", label: "Video-Slide", hint: "Kurzes Video, ohne Hintergrund." },
];

export type SlideTemplate = {
  key: string;
  label: string;
  description: string;
};

/** Ruhige Design-Vorlagen für Slides. Bild, Titel, Teaser und CTA bleiben überschreibbar. */
export const HERO_SLIDE_TEMPLATES: SlideTemplate[] = [
  { key: "editorial_dark", label: "Dunkles Editorial", description: "Dunkler Grund mit feiner Rasterstruktur." },
  { key: "studio_paper", label: "Studio-Papier", description: "Helles Papier mit geometrischen Flächen." },
  { key: "blueprint", label: "Blueprint", description: "Creator-Workspace mit technischem Raster." },
  { key: "neon_edge", label: "Neon-Kante", description: "Dezente Leuchtkante auf dunklem Grund." },
  { key: "poster", label: "Papier-Poster", description: "Klare Typografie im Poster-Stil." },
  { key: "product_announce", label: "Produktankündigung", description: "Minimalistisch und sachlich." },
  { key: "pro_gold", label: "Pro Spotlight", description: "Gold und Schwarz, seriös." },
  { key: "gradient_abstract", label: "Abstrakter Verlauf", description: "Ruhiger 3D-/Gradient-Hintergrund." },
  { key: "sunset", label: "Abendrot", description: "Warmer Verlauf aus Violett und Orange." },
  { key: "ocean", label: "Tiefsee", description: "Ruhiges Dunkelblau mit Türkis." },
  { key: "forest", label: "Wald", description: "Dunkles Grün, seriös." },
  { key: "violet", label: "Nachtviolett", description: "Dunkles Violett mit weichem Licht." },
  { key: "teal_glow", label: "Türkis-Schimmer", description: "Dunkler Grund mit Türkis-Licht." },
  { key: "rose_paper", label: "Rosé-Papier", description: "Helles Papier mit zartem Rosé." },
  { key: "sand", label: "Wüstensand", description: "Warmer, heller Sandton." },
  { key: "mono_light", label: "Hell & Klar", description: "Helles Grau, sehr sachlich." },
];

export const DEFAULT_SLIDE_TEMPLATE = "editorial_dark";

export const SLIDE_HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

/** Nur sichere Hex-Farben (#rrggbb) übernehmen. */
export function safeSlideColor(value: unknown): string {
  return typeof value === "string" && SLIDE_HEX_COLOR_RE.test(value.trim()) ? value.trim().toLowerCase() : "";
}

function hexLuminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return 0;
  const r = parseInt(match[1]!, 16);
  const g = parseInt(match[2]!, 16);
  const b = parseInt(match[3]!, 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Helle Farbe? Dann dunkle Schrift verwenden. */
export function isLightSlideColor(hex: string): boolean {
  return hexLuminance(hex) > 0.6;
}

/** Lesbare Textfarbe für einen Hintergrund. */
export function readableTextOn(hex: string): string {
  return isLightSlideColor(hex) ? "#0f172a" : "#f8fafc";
}

/** Effektive Textfarbe eines Slides: eigene Farbe, sonst passend zum Hintergrund. */
export function slideTextColor(slide: Pick<HeroSlide, "bgColor" | "textColor" | "template">): string {
  if (slide.textColor) return slide.textColor;
  if (slide.bgColor) return readableTextOn(slide.bgColor);
  return slideTemplateIsLight(slide.template) ? "#0f172a" : "#f8fafc";
}

/** Helle Vorlagen bekommen dunkle Schrift. */
export function slideTemplateIsLight(template: string | null | undefined): boolean {
  return template === "studio_paper" || template === "poster" || template === "rose_paper" || template === "sand" || template === "mono_light";
}

/** Datum als TT.MM.JJJJ für Slides. */
export function formatPatchDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : "";
}

/** Hintergrund eines Slides ohne Bild: eigene Farbe vor Design-Vorlage. */
export function slideBackground(slide: Pick<HeroSlide, "template" | "bgColor">): string {
  return slide.bgColor || slideTemplateBackground(slide.template);
}

/** Ruhiger Hintergrund je Design-Vorlage (überschreibbar durch Bild). */
export function slideTemplateBackground(template: string | null | undefined): string {
  switch (template) {
    case "studio_paper":
      return "linear-gradient(135deg,#f6f1e7 0%,#ebe2d0 45%,#f7f4ee 100%)";
    case "blueprint":
      return "linear-gradient(135deg,#0f2540 0%,#12395f 55%,#0c1c30 100%)";
    case "neon_edge":
      return "radial-gradient(circle at 15% 0%,#2b1a4d 0%,#0b1220 55%,#05070d 100%)";
    case "poster":
      return "linear-gradient(180deg,#f5efe3 0%,#e9dfcb 100%)";
    case "product_announce":
      return "linear-gradient(135deg,#111827 0%,#1f2937 60%,#0b1220 100%)";
    case "pro_gold":
      return "linear-gradient(135deg,#0b0b0d 0%,#1c1608 55%,#3b2c0a 100%)";
    case "gradient_abstract":
      return "radial-gradient(circle at 80% 20%,#3b4cca 0%,#151b3d 45%,#090b18 100%)";
    case "sunset":
      return "linear-gradient(135deg,#1d0f2b 0%,#5b2143 55%,#b3543f 100%)";
    case "ocean":
      return "linear-gradient(135deg,#04192e 0%,#0b3a5e 55%,#0e6b7a 100%)";
    case "forest":
      return "linear-gradient(135deg,#071a12 0%,#123524 55%,#1f5138 100%)";
    case "violet":
      return "radial-gradient(circle at 20% 20%,#4c2a85 0%,#1b1238 55%,#0a0818 100%)";
    case "teal_glow":
      return "radial-gradient(circle at 80% 80%,#0f766e 0%,#0b2b2b 50%,#050d0d 100%)";
    case "rose_paper":
      return "linear-gradient(135deg,#fdf2f4 0%,#f7d9df 55%,#fbe9ed 100%)";
    case "sand":
      return "linear-gradient(135deg,#f5ecd7 0%,#e6d2ae 55%,#d9c193 100%)";
    case "mono_light":
      return "linear-gradient(135deg,#f8fafc 0%,#e2e8f0 60%,#f1f5f9 100%)";
    default:
      return "linear-gradient(135deg,#0d1117 0%,#161b26 55%,#0a0d14 100%)";
  }
}

/** Slide-Typen, die automatisch aus einem Produkt befüllt werden können. */
export const PRODUCT_SLIDE_TYPES: HeroSlideType[] = ["product", "pro_product", "new"];

/** Slide-Typen, die automatisch aus einem Shop befüllt werden können. */
export const SHOP_SLIDE_TYPES: HeroSlideType[] = ["shop"];

export type ShowcaseFlow = {
  /** Design-Vorlagen und eigene Hintergrundfarbe anbieten. */
  background: boolean;
  /** Produkt-Auswahl anbieten. */
  product: boolean;
  /** Shop-Auswahl anbieten. */
  shop: boolean;
  /** Felder für Patch-Notes anbieten. */
  patch: boolean;
  /** Video-URL anbieten. */
  video: boolean;
  /** Eigenes Bild (Auswahl, Upload, URL) anbieten. */
  image: boolean;
  /** Eigenen Ziel-Link anbieten. */
  link: boolean;
};

/** Welche Optionen ein Slide-Typ braucht. Andere Optionen werden im Baukasten ausgeblendet. */
export function showcaseFlowFor(type: HeroSlideType): ShowcaseFlow {
  return {
    // Produkt- und Shop-Slides bringen ihr Bild selbst mit. Video und Deko füllen den Slide auch ohne Hintergrund.
    background:
      type !== "video" &&
      type !== "deco" &&
      !PRODUCT_SLIDE_TYPES.includes(type) &&
      !SHOP_SLIDE_TYPES.includes(type),
    product: PRODUCT_SLIDE_TYPES.includes(type),
    shop: SHOP_SLIDE_TYPES.includes(type),
    patch: type === "patch_note",
    video: type === "video",
    // Bild und Link kommen bei Produkt und Shop direkt aus der Auswahl.
    image: !PRODUCT_SLIDE_TYPES.includes(type) && !SHOP_SLIDE_TYPES.includes(type),
    link: !PRODUCT_SLIDE_TYPES.includes(type) && !SHOP_SLIDE_TYPES.includes(type),
  };
}

export const SHOWCASE_STEPS = [
  { id: "category", label: "Kategorie" },
  { id: "background", label: "Hintergrund" },
  { id: "layout", label: "Layout" },
  { id: "content", label: "Inhalt" },
] as const;

export type ShowcaseStepId = (typeof SHOWCASE_STEPS)[number]["id"];

/** Sichtbare Schritte für einen Slide-Typ in sinnvoller Reihenfolge. Unnötige Schritte fallen weg. */
export function showcaseStepsFor(type: HeroSlideType): { id: ShowcaseStepId; label: string }[] {
  const flow = showcaseFlowFor(type);
  const order: ShowcaseStepId[] = flow.product || flow.shop
    ? ["category", "content", "layout"]
    : flow.patch
      ? ["category", "content", "background", "layout"]
      : flow.background
        ? ["category", "background", "layout", "content"]
        : ["category", "layout", "content"];
  return order.map((id) => SHOWCASE_STEPS.find((step) => step.id === id)!);
}

export const HERO_SLIDE_LIMITS = { slides: 24, badge: 24, title: 80, teaser: 140, ctaLabel: 28, url: 2048, patchVersion: 24, patchChanges: 12 } as const;

export const DEFAULT_HERO_SLIDES: HeroSlide[] = [
  {
    id: "default-pro",
    type: "patch_note",
    badge: "PATCH-NOTES",
    title: "CreaHQ Pro & Shop-Studio sind live",
    teaser: "Eigenes Shop-Design, Spotlight-Platzierung und neue Verkaufs-Statistiken für deinen Creator-Shop.",
    imageUrl: "/hero/slide-pro.webp",
    videoUrl: "",
    ctaLabel: "Update lesen",
    href: "/patch-notes",
    active: true,
    template: "pro_gold",
    bgColor: "",
    textColor: "",
    layout: "bottom_left",
    patchVersion: "v1.0.0",
    patchDate: "2026-12-18",
    patchChanges: ["CreaHQ Pro und Shop-Studio sind live.", "Service-Angebote werden sofort veröffentlicht."],
  },
  {
    id: "default-assets",
    type: "product",
    badge: "SERVICES",
    title: "Kreative Services von echten Anbietern",
    teaser: "Website Building, Design, Video & Audio, Gaming, Automationen und 3D-Druck — mit Paketen und Briefing.",
    imageUrl: "/hero/slide-assets.webp",
    videoUrl: "",
    ctaLabel: "Services ansehen",
    href: "/browse",
    active: true,
    template: "editorial_dark",
    bgColor: "",
    textColor: "",
    layout: "bottom_left",
    patchVersion: "",
    patchDate: "",
    patchChanges: [],
  },
  {
    id: "default-community",
    type: "promo",
    badge: "TREUHAND",
    title: "10 Tage Treuhand für jede Buchung",
    teaser: "Das Geld bleibt gesichert, bis du die Lieferung abnimmst. Danach wird die Auszahlung automatisch freigegeben.",
    imageUrl: "/hero/slide-community.webp",
    videoUrl: "",
    ctaLabel: "Kategorien entdecken",
    href: "/kategorien",
    active: true,
    template: "studio_paper",
    bgColor: "",
    textColor: "",
    layout: "bottom_left",
    patchVersion: "",
    patchDate: "",
    patchChanges: [],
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

/** Erlaubt nur sichere Bild- oder direkte Video-URLs (keine YouTube-Seitenlinks). */
export function safeSlideMediaUrl(value: unknown, kind: "image" | "video" = "image"): string {
  const url = safeSlideUrl(value);
  if (!url) return "";
  if (url.startsWith("/")) return url;
  const path = url.split(/[?#]/)[0]?.toLowerCase() ?? "";
  if (/youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|instagram\.com/.test(url.toLowerCase())) return "";
  if (kind === "image") return /\.(png|jpe?g|webp|gif|avif|svg)$/.test(path) || path.length > 0 ? url : "";
  return /\.(mp4|webm)$/.test(path) ? url : "";
}

export function sanitizePatchChanges(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((entry) => typeof entry === "string" ? entry.replace(/\s+/g, " ").trim().slice(0, 180) : "")
    .filter(Boolean)
    .slice(0, HERO_SLIDE_LIMITS.patchChanges);
}

export function sanitizeHeroSlide(input: unknown, index: number): HeroSlide | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const title = clean(raw.title, HERO_SLIDE_LIMITS.title);
  const type = HERO_SLIDE_TYPES.some((t) => t.value === raw.type) ? (raw.type as HeroSlideType) : "product";
  const href = safeSlideUrl(raw.href) || (type === "patch_note" ? "/patch-notes" : "");
  if (!title || !href) return null;
  const id = clean(raw.id, 64).replace(/[^a-zA-Z0-9_-]/g, "") || `slide-${index + 1}`;
  const template = HERO_SLIDE_TEMPLATES.some((t) => t.key === raw.template) ? String(raw.template) : DEFAULT_SLIDE_TEMPLATE;
  const patchDate = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.patchDate ?? "")) ? String(raw.patchDate) : "";
  return {
    id,
    type,
    badge: clean(raw.badge, HERO_SLIDE_LIMITS.badge).toUpperCase(),
    title,
    teaser: clean(raw.teaser, HERO_SLIDE_LIMITS.teaser),
    imageUrl: safeSlideMediaUrl(raw.imageUrl, "image"),
    videoUrl: safeSlideMediaUrl(raw.videoUrl, "video"),
    ctaLabel: clean(raw.ctaLabel, HERO_SLIDE_LIMITS.ctaLabel) || "Ansehen",
    href,
    active: raw.active !== false,
    template,
    bgColor: safeSlideColor(raw.bgColor),
    textColor: safeSlideColor(raw.textColor),
    layout: safeSlideLayout(raw.layout),
    patchVersion: clean(raw.patchVersion, HERO_SLIDE_LIMITS.patchVersion),
    patchDate,
    patchChanges: sanitizePatchChanges(raw.patchChanges),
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

/** Patch-Note-Ziel eines Slides: konkrete Patch-Note-ID oder die Übersichtsseite. */
export function patchNoteHref(slide: HeroSlide): string {
  if (slide.type !== "patch_note") return slide.href;
  if (slide.href.startsWith("/patch-notes")) {
    if (slide.href.includes("#")) return slide.href;
    return `/patch-notes#${slide.id}`;
  }
  return slide.href;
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

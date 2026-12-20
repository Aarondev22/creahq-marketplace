export type ShopModuleType = "highlight" | "products" | "text" | "image" | "info" | "faq" | "social" | "cta";

export type ShopModule = {
  id: string;
  type: ShopModuleType;
  title: string;
  text: string;
  imageUrl: string;
  /** Ziel für CTA-, Social- oder Bild-Module: https://… oder /pfad */
  linkUrl: string;
  /** Produktauswahl für Highlight-Module. */
  listingId: string;
  hidden: boolean;
};

export const SHOP_MODULE_TYPES: { type: ShopModuleType; label: string; hint: string }[] = [
  { type: "highlight", label: "Highlight-Produkt", hint: "Hebt ein Produkt deines Shops hervor." },
  { type: "products", label: "Produktreihe", hint: "Zeigt bis zu vier Produkte aus deinem Schaufenster." },
  { type: "text", label: "Text / Über uns", hint: "Freier Text mit Zeilenumbrüchen." },
  { type: "image", label: "Bild / Banner", hint: "Bild-URL und optionaler Link." },
  { type: "info", label: "Info-Karte", hint: "Kurze Hinweise zu Versand, Lizenzen oder Support." },
  { type: "faq", label: "FAQ", hint: "Fragen und Antworten, eine Zeile pro Eintrag." },
  { type: "social", label: "Social-Links", hint: "Ein Link zu deiner Seite oder deinem Profil." },
  { type: "cta", label: "Call-to-Action", hint: "Button mit eigenem Titel und Link." },
];

const TYPE_SET = new Set(SHOP_MODULE_TYPES.map((entry) => entry.type));
const clean = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export function isSafeShopModuleLink(value: unknown): value is string {
  const url = typeof value === "string" ? value.trim() : "";
  if (!url) return false;
  if (url.startsWith("/") && !url.startsWith("//")) return true;
  if (!/^https:\/\//i.test(url)) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function isSafeShopModuleImageUrl(value: unknown): value is string {
  const url = typeof value === "string" ? value.trim() : "";
  if (!url) return false;
  return isSafeShopModuleLink(url) && !url.startsWith("/");
}

export function parseShopModules(raw: unknown): ShopModule[] {
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(record.shopModules) ? record.shopModules : [];
  const seen = new Set<string>();
  return list.slice(0, 16).flatMap((entry, index) => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    if (!TYPE_SET.has(item.type as ShopModuleType)) return [];
    const id = clean(item.id, 64).replace(/[^a-zA-Z0-9_-]/g, "") || `modul-${index + 1}`;
    if (seen.has(id)) return [];
    seen.add(id);
    const imageUrl = clean(item.imageUrl, 2048);
    const linkUrl = clean(item.linkUrl, 2048);
    const listingId = clean(item.listingId, 64);
    return [{
      id,
      type: item.type as ShopModuleType,
      title: clean(item.title, 120),
      text: clean(item.text, 1200),
      imageUrl: isSafeShopModuleImageUrl(imageUrl) ? imageUrl : "",
      linkUrl: isSafeShopModuleLink(linkUrl) ? linkUrl : "",
      listingId: /^[0-9a-f-]{36}$/i.test(listingId) ? listingId : "",
      hidden: item.hidden === true,
    }];
  });
}

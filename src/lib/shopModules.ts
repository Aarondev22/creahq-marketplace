export type ShopModuleType = "highlight" | "products" | "text" | "image" | "info" | "faq" | "social" | "cta";

export type ShopModule = {
  id: string;
  type: ShopModuleType;
  title: string;
  text: string;
  imageUrl: string;
  hidden: boolean;
};

export const SHOP_MODULE_TYPES: { type: ShopModuleType; label: string }[] = [
  { type: "highlight", label: "Highlight-Produkt" },
  { type: "products", label: "Produktreihe" },
  { type: "text", label: "Text / Über uns" },
  { type: "image", label: "Bild / Banner" },
  { type: "info", label: "Info-Karte" },
  { type: "faq", label: "FAQ" },
  { type: "social", label: "Social-Links" },
  { type: "cta", label: "Call-to-Action" },
];

const TYPE_SET = new Set(SHOP_MODULE_TYPES.map((entry) => entry.type));
const clean = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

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
    return [{
      id,
      type: item.type as ShopModuleType,
      title: clean(item.title, 120),
      text: clean(item.text, 1200),
      imageUrl: /^https:\/\//.test(imageUrl) || (imageUrl.startsWith("/") && !imageUrl.startsWith("//")) ? imageUrl : "",
      hidden: item.hidden === true,
    }];
  });
}

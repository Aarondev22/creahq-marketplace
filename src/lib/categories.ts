export const PRODUCT_CATEGORIES = [
  {
    slug: "website-building",
    label: "Website Building",
    aliases: ["website", "web", "webdesign", "landingpage", "webentwicklung", "website building"],
  },
  {
    slug: "design",
    label: "Design",
    aliases: ["design", "grafik", "logo", "branding", "illustration", "ui", "ux"],
  },
  {
    slug: "video-audio",
    label: "Video & Audio",
    aliases: ["video", "audio", "musik", "sound", "schnitt", "motion", "foto", "fotografie", "musik & sound", "video & audio"],
  },
  {
    slug: "gaming",
    label: "Gaming",
    aliases: ["gaming", "game", "esports", "coaching", "twitch", "stream"],
  },
  {
    slug: "automationen",
    label: "Automationen",
    aliases: ["automation", "automatisierung", "workflow", "n8n", "zapier", "bot", "ki"],
  },
  {
    slug: "3d-druck",
    label: "3D-Druck & Anleitungen",
    aliases: ["3d", "3d-druck", "druck", "anleitung", "tutorial", "3d print", "3d & druck"],
  },
  {
    slug: "beratung",
    label: "Beratung & Sonstiges",
    aliases: ["beratung", "coaching", "consulting", "weiteres", "sonstiges"],
  },
] as const;

export function getProductCategory(slugOrValue: string) {
  const normalized = slugOrValue.toLowerCase().trim();
  return PRODUCT_CATEGORIES.find(
    (category) =>
      category.slug === normalized ||
      category.label.toLowerCase() === normalized ||
      category.aliases.some((alias) => alias.toLowerCase() === normalized),
  );
}

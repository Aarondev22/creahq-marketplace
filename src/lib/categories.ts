export const PRODUCT_CATEGORIES = [
  {
    slug: "illustration",
    label: "Illustration & Grafik",
    aliases: ["illustration", "grafik", "Illustration"],
  },
  { slug: "templates", label: "Templates & UI", aliases: ["templates", "ui", "notion", "figma"] },
  { slug: "3d", label: "3D & Druck", aliases: ["3d", "druck"] },
  { slug: "presets", label: "Presets & Filter", aliases: ["presets", "filter"] },
  {
    slug: "code",
    label: "Code & Scripts",
    aliases: ["code", "snippets", "scripts", "Code & Snippets"],
  },
  { slug: "schrift", label: "Fonts & Typografie", aliases: ["fonts", "schrift", "typografie"] },
  {
    slug: "audio",
    label: "Audio & Sound-Effekte",
    aliases: ["audio", "sound", "musik", "Musik & Sound"],
  },
  { slug: "fotovideo", label: "Foto & Video-Assets", aliases: ["foto", "video", "Foto & Video"] },
  { slug: "weiteres", label: "Weiteres / Sonstiges", aliases: ["weiteres", "sonstiges"] },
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

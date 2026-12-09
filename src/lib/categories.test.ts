import { describe, expect, it } from "vitest";
import { getProductCategory, PRODUCT_CATEGORIES } from "@/lib/categories";

describe("product categories", () => {
  it("provides the nine digital marketplace categories including a catch-all", () => {
    expect(PRODUCT_CATEGORIES.map((category) => category.slug)).toEqual([
      "illustration",
      "templates",
      "3d",
      "presets",
      "code",
      "schrift",
      "audio",
      "fotovideo",
      "weiteres",
    ]);
    expect(PRODUCT_CATEGORIES.at(-1)).toMatchObject({
      slug: "weiteres",
      label: "Weiteres / Sonstiges",
    });
  });

  it("resolves legacy audio names to the current category", () => {
    expect(getProductCategory("Musik & Sound")?.slug).toBe("audio");
    expect(getProductCategory("musik")?.label).toBe("Audio & Sound-Effekte");
  });
});

import { describe, expect, it } from "vitest";
import { getProductCategory, PRODUCT_CATEGORIES } from "@/lib/categories";

describe("service categories", () => {
  it("provides creative service categories including a catch-all", () => {
    expect(PRODUCT_CATEGORIES.map((category) => category.slug)).toEqual([
      "website-building",
      "design",
      "video-audio",
      "gaming",
      "automationen",
      "3d-druck",
      "beratung",
    ]);
    expect(PRODUCT_CATEGORIES.at(-1)).toMatchObject({
      slug: "beratung",
      label: "Beratung & Sonstiges",
    });
  });

  it("resolves legacy names to the current category", () => {
    expect(getProductCategory("Musik & Sound")?.slug).toBe("video-audio");
    expect(getProductCategory("Webdesign")?.label).toBe("Website Building");
    expect(getProductCategory("3D & Druck")?.slug).toBe("3d-druck");
  });
});

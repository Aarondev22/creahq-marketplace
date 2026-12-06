import { expect, it } from "vitest";
import { mixSpotlight } from "./spotlight";
it("mischt Produkte auch bei nur zwei Creatorn und verteilt die ersten Plätze", () => {
  const products = Array.from({ length: 12 }, (_, i) => ({ id: i, seller_id: i < 6 ? "a" : "b" }));
  const first = mixSpotlight(products, () => 0);
  const next = mixSpotlight(products, () => 0.99);
  expect(first).not.toEqual(next);
  expect(first).toHaveLength(10);
  expect(new Set(first.map(p => p.id)).size).toBe(10);
  expect(first[0]?.seller_id).not.toBe(first[1]?.seller_id);
});
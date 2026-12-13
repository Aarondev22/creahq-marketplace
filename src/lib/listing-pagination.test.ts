import { describe, expect, it } from "vitest";
import { paginateListings } from "./listing-pagination";

describe("paginateListings", () => {
  it("returns one page and indicates when more listings remain", () => {
    const result = paginateListings(Array.from({ length: 49 }, (_, index) => index), 0, 48);

    expect(result.items).toHaveLength(48);
    expect(result.items[47]).toBe(47);
    expect(result.hasMore).toBe(true);
  });

  it("returns the final partial page without a false next page", () => {
    const result = paginateListings(Array.from({ length: 50 }, (_, index) => index), 48, 48);

    expect(result.items).toEqual([48, 49]);
    expect(result.hasMore).toBe(false);
  });
});

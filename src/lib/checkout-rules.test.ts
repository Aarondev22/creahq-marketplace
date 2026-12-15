import { describe, expect, it } from "vitest";
import { allocateDiscount, requiresPayment, sellerBlocksBuyer, remainingCredit } from "./checkout-rules";
import { parseShopCode } from "./shopCode";

describe("Kaufregeln", () => {
  it("verhindert Neukäufe beim blockierenden Verkäufer", () => {
    expect(sellerBlocksBuyer([{ blocker_id: "seller", blocked_id: "buyer" }], ["seller", "other"], "buyer")).toBe(true);
    expect(sellerBlocksBuyer([{ blocker_id: "seller", blocked_id: "buyer" }], ["other"], "buyer")).toBe(false);
  });
  it("benötigt nach Rabatt auf 0 Euro keine Zahlung", () => {
    expect(requiresPayment(0)).toBe(false);
    expect(requiresPayment(50)).toBe(true);
  });
  it("behält von 100 Euro nach 30 Euro Einkauf 70 Euro", () => {
    expect(remainingCredit(10000, 3000)).toBe(7000);
    expect(() => remainingCredit(10000, 10001)).toThrow();
  });
  it("rabattiert ausschließlich Artikel des eigenen Shops", () => {
    expect(allocateDiscount([{ seller_id: "shop", total: 3000 }, { seller_id: "other", total: 5000 }], "fixed", 10000, "shop")).toEqual([3000, 0]);
  });
  it("verteilt einen festen Euro-Rabatt ohne Rundungsverlust", () => {
    expect(allocateDiscount([{ seller_id: "shop", total: 101 }, { seller_id: "shop", total: 101 }], "fixed", 101, "shop")).toEqual([50, 51]);
  });
  it("Free zeigt keinen Shop-Code und ignoriert alte Baustein-Daten", () => {
    const stored = { customHtml: "<h2>Code</h2>", customCss: "h2{}", mode: "blocks", blocks: [{ type: "heading", title: "Test" }] };
    expect(parseShopCode(stored, false)).toEqual({ html: "", css: "" });
    expect(parseShopCode(stored, true)).toEqual({ html: "<h2>Code</h2>", css: "h2{}" });
  });
});
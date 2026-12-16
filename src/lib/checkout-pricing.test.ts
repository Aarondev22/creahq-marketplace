import { describe, expect, it } from "vitest";
import { buyerProtectionFeeCents } from "./fees";
import { priceForLicense } from "./license-pricing";
import {
  applyDiscountToLines,
  applyShopCreditToLines,
  calculateCheckoutTotals,
} from "./checkout-pricing";

describe("Checkout-Preislogik", () => {
  it("kombiniert Lizenzaufpreis, Rabatt, Shop-Guthaben und Trinkgeld", () => {
    const licensePrice = priceForLicense({
      basePriceCents: 1000,
      licenseType: "commercial",
      hasCommercialLicense: true,
      commercialPriceCents: 500,
    });
    expect(licensePrice).toBe(1500);

    const line = {
      seller_id: "seller-1",
      unit_price_cents: licensePrice!,
      qty: 1,
      tip_cents: 500,
    };

    const discounted = applyDiscountToLines([line], {
      kind: "percent",
      amount: 10,
      ownerId: "seller-1",
      eligibleSellers: ["seller-1"],
    });
    expect(discounted.lines[0]?.unit_price_cents).toBe(1350);
    expect(discounted.discountCents).toBe(150);

    const credited = applyShopCreditToLines(discounted.lines, { "seller-1": 350 });
    expect(credited.lines[0]?.unit_price_cents).toBe(1000);
    expect(credited.creditCents).toBe(350);

    const totals = calculateCheckoutTotals(credited.lines, 0);
    expect(totals.productsTotalCents).toBe(1000);
    expect(totals.totalTipCents).toBe(500);
    expect(totals.protectionFeeCents).toBe(buyerProtectionFeeCents(1000));
    expect(totals.totalCents).toBe(1000 + 500 + buyerProtectionFeeCents(1000));
  });

  it("rabattiert nur berechtigte Shops und verteilt Cent-Reste", () => {
    const result = applyDiscountToLines(
      [
        { seller_id: "shop", unit_price_cents: 101, qty: 1 },
        { seller_id: "other", unit_price_cents: 500, qty: 1 },
      ],
      { kind: "fixed", amount: 1000, ownerId: "shop", eligibleSellers: ["shop"] },
    );
    expect(result.lines.map((line) => line.unit_price_cents)).toEqual([0, 500]);
    expect(result.discountCents).toBe(101);
  });

  it("wendet Guthaben nur auf Einzelstücke an und nie über den Preis hinaus", () => {
    const result = applyShopCreditToLines(
      [
        { seller_id: "shop", unit_price_cents: 300, qty: 1 },
        { seller_id: "shop", unit_price_cents: 900, qty: 2 },
      ],
      { shop: 500 },
    );
    expect(result.lines[0]?.unit_price_cents).toBe(0);
    expect(result.lines[1]?.unit_price_cents).toBe(900);
    expect(result.creditCents).toBe(300);
  });
});

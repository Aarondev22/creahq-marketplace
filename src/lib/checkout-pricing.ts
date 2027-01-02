import { allocateDiscount } from "@/lib/checkout-rules";
import { buyerProtectionFeeCents } from "@/lib/fees";

export type CheckoutPricingLine = {
  seller_id: string;
  unit_price_cents: number;
  qty: number;
  tip_cents?: number;
};

export function applyDiscountToLines<T extends { seller_id: string; unit_price_cents: number; qty: number }>(
  lines: T[],
  discount: {
    kind: "percent" | "fixed";
    amount: number;
    ownerId: string | null;
    eligibleSellers: string[];
  },
): { lines: T[]; discountCents: number } {
  const before = lines.reduce((sum, line) => sum + line.unit_price_cents * line.qty, 0);
  const allocations = allocateDiscount(
    lines.map((line) => ({
      seller_id: line.seller_id,
      total: discount.eligibleSellers.includes(line.seller_id)
        ? line.unit_price_cents * line.qty
        : 0,
    })),
    discount.kind,
    discount.amount,
    discount.ownerId,
  );
  const next = lines.map((line, index) => ({
    ...line,
    unit_price_cents:
      line.unit_price_cents - Math.floor((allocations[index] ?? 0) / line.qty),
  }));
  const after = next.reduce((sum, line) => sum + line.unit_price_cents * line.qty, 0);
  return { lines: next, discountCents: before - after };
}

/** Wendet Shop-Guthaben auf digitale Einzelstücke an, wie es die DB-Funktion tut. */
export function applyShopCreditToLines<T extends { seller_id: string; unit_price_cents: number; qty: number }>(
  lines: T[],
  creditBySeller: Record<string, number>,
): { lines: T[]; creditCents: number } {
  const remaining = new Map(
    Object.entries(creditBySeller).map(([sellerId, cents]) => [
      sellerId,
      Math.max(0, Math.floor(cents)),
    ]),
  );
  let creditCents = 0;
  const next = lines.map((line) => {
    if (line.qty !== 1) return line;
    const available = remaining.get(line.seller_id) ?? 0;
    const take = Math.min(available, line.unit_price_cents);
    if (take <= 0) return line;
    remaining.set(line.seller_id, available - take);
    creditCents += take;
    return { ...line, unit_price_cents: line.unit_price_cents - take };
  });
  return { lines: next, creditCents };
}

export function calculateCheckoutTotals(
  lines: CheckoutPricingLine[],
  shippingCents: number,
  buyerIsPro = false,
): {
  productsTotalCents: number;
  totalTipCents: number;
  protectionFeeCents: number;
  totalCents: number;
} {
  const productsTotalCents = lines.reduce(
    (sum, line) => sum + line.unit_price_cents * line.qty,
    0,
  );
  const totalTipCents = lines.reduce((sum, line) => sum + (line.tip_cents ?? 0), 0);
  const protectionFeeCents = buyerProtectionFeeCents(productsTotalCents, buyerIsPro);
  return {
    productsTotalCents,
    totalTipCents,
    protectionFeeCents,
    totalCents: productsTotalCents + shippingCents + protectionFeeCents + totalTipCents,
  };
}

export const MIN_FEE_CENTS = 60;
export const PRO_MIN_FEE_CENTS = 50;
export type ProductKind = "digital" | "physical";

export function buyerProtectionFeeCents(subtotalCents: number): number {
  if (!Number.isFinite(subtotalCents) || subtotalCents <= 0) return 0;
  return Math.round(subtotalCents * 0.032) + 30;
}

// Standard starts at 17% digital / 12% physical; Pro is one percentage point lower.
export const FEES = {
  digitalStartPct: 15,
  physicalStartPct: 15,
  tierSize: 25,
  reductionPerTier: 1,
  tierStages: 4,
  digitalFloorPct: 11,
  physicalFloorPct: 11,
  proDigitalStartPct: 10,
  proPhysicalStartPct: 10,
  proFloorPct: 6,
  freeFixedCents: 40,
  proFixedCents: 30,
};
export function feeRate(kind: ProductKind, salesThisMonth: number, isPro = false) {
  const start = isPro
    ? kind === "digital" ? FEES.proDigitalStartPct : FEES.proPhysicalStartPct
    : kind === "digital" ? FEES.digitalStartPct : FEES.physicalStartPct;
  const floor = isPro ? FEES.proFloorPct : kind === "digital" ? FEES.digitalFloorPct : FEES.physicalFloorPct;
  const stages = Math.min(FEES.tierStages, Math.floor(salesThisMonth / FEES.tierSize));
  return Math.max(
    floor,
    start - stages * FEES.reductionPerTier,
  );
}

export function feeCents(priceCents: number, isPro = false, kind: ProductKind = "digital") {
  const rate = feeRate(kind, 0, isPro) / 100;
  const fixed = isPro ? FEES.proFixedCents : FEES.freeFixedCents;
  const minimum = isPro ? PRO_MIN_FEE_CENTS : MIN_FEE_CENTS;
  return Math.min(priceCents, Math.max(minimum, Math.round(priceCents * rate) + fixed));
}

export function sellerPayoutCents(
  priceCents: number,
  isPro = false,
  kind: ProductKind = "digital",
) {
  return priceCents - feeCents(priceCents, isPro, kind);
}

export function feeForSale(input: {
  kind: ProductKind;
  priceCents: number;
  salesThisMonth: number;
  isPro?: boolean;
}) {
  const rate = feeRate(input.kind, input.salesThisMonth, input.isPro);
  const fixed = input.isPro ? FEES.proFixedCents : FEES.freeFixedCents;
  const minimum = input.isPro ? PRO_MIN_FEE_CENTS : MIN_FEE_CENTS;
  const fee = Math.min(
    input.priceCents,
    Math.max(minimum, Math.round((input.priceCents * rate) / 100) + fixed),
  );
  return { feeRate: rate, feeCents: fee, payoutCents: input.priceCents - fee };
}

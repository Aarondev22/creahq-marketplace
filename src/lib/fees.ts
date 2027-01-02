export const MIN_FEE_CENTS = 60;
export const PRO_MIN_FEE_CENTS = 50;
export const MIN_TIP_CENTS = 200;
export const BUYER_PROTECTION_PERCENT = 3.2;
export const BUYER_PROTECTION_FIXED_CENTS = 30;
export type ProductKind = "digital";

export function buyerProtectionFeeCents(subtotalCents: number, isPro = false): number {
  if (isPro || !Number.isFinite(subtotalCents) || subtotalCents <= 0) return 0;
  return Math.round(subtotalCents * (BUYER_PROTECTION_PERCENT / 100)) + BUYER_PROTECTION_FIXED_CENTS;
}

export const FEES = {
  digitalStartPct: 15,
  tierSize: 25,
  reductionPerTier: 1,
  tierStages: 5,
  digitalFloorPct: 10,
  proDigitalStartPct: 10,
  proFloorPct: 5,
  freeFixedCents: 40,
  proFixedCents: 30,
};
export function feeRate(_kind: ProductKind, salesThisMonth: number, isPro = false) {
  const start = isPro ? FEES.proDigitalStartPct : FEES.digitalStartPct;
  const floor = isPro ? FEES.proFloorPct : FEES.digitalFloorPct;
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

export type FeeTier = {
  stage: number;
  minSales: number;
  maxSales: number | null;
  ratePct: number;
};

/** Sechs Stufen (0 bis 5): jeweils 25 Verkäufe bis zur nächsten Stufe. */
export function feeTiers(isPro = false): FeeTier[] {
  const start = isPro ? FEES.proDigitalStartPct : FEES.digitalStartPct;
  const floor = isPro ? FEES.proFloorPct : FEES.digitalFloorPct;
  return Array.from({ length: FEES.tierStages + 1 }, (_, stage) => {
    const minSales = stage * FEES.tierSize;
    return {
      stage,
      minSales,
      maxSales: stage === FEES.tierStages ? null : minSales + FEES.tierSize - 1,
      ratePct: Math.max(floor, start - stage * FEES.reductionPerTier),
    };
  });
}

/** Aktuelle Stufe und verbleibende Verkäufe bis zum nächsten Rabatt. */
export function feeProgress(salesThisMonth: number, isPro = false) {
  const sales = Math.max(0, Math.floor(Number(salesThisMonth) || 0));
  const tiers = feeTiers(isPro);
  const current = tiers[Math.min(FEES.tierStages, Math.floor(sales / FEES.tierSize))]!;
  const next = tiers.find((tier) => tier.stage === current.stage + 1) ?? null;
  return {
    ratePct: current.ratePct,
    stage: current.stage,
    maxStage: FEES.tierStages,
    nextRatePct: next?.ratePct ?? null,
    salesToNext: next ? Math.max(0, next.minSales - sales) : 0,
  };
}

/** Liest einen Trinkgeldbetrag in Euro (z. B. "5,50") als ganze Cent. */
export function parseTipInputCents(value: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(String(value ?? "").trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function validateTipCents(tipCents: number): string | null {
  if (!Number.isSafeInteger(tipCents) || tipCents < 0) {
    return "Bitte einen Trinkgeldbetrag in ganzen Cent angeben.";
  }
  if (tipCents !== 0 && tipCents < MIN_TIP_CENTS) {
    return "Trinkgeld ist erst ab 2,00 € möglich.";
  }
  return null;
}

/**
 * Trinkgeld nutzt dieselbe gestaffelte Verkaufsgebühr wie ein digitaler Verkauf
 * (Prozent + Festanteil + Mindestgebühr). Käuferschutz fällt beim Trinkgeld nicht an.
 * Trinkgeld zählt selbst nicht als Verkauf für die 25er-Stufen.
 */
export function calculateTipSplit(
  tipCents: number,
  options?: { isPro?: boolean; salesThisMonth?: number },
) {
  if (validateTipCents(tipCents) || tipCents === 0) {
    return { creatorShareCents: 0, creahqShareCents: 0, buyerProtectionFeeCents: 0 };
  }
  const sale = feeForSale({
    kind: "digital",
    priceCents: tipCents,
    salesThisMonth: options?.salesThisMonth ?? 0,
    isPro: options?.isPro ?? false,
  });
  return {
    creatorShareCents: sale.payoutCents,
    creahqShareCents: sale.feeCents,
    buyerProtectionFeeCents: 0,
  };
}

export const ORDER_BUMP_PLATFORM_PERCENT = 20;

/** Verkaufte Zusatz-Empfehlung: pauschal 20 % CreaHQ, 80 % Creator. */
export function calculateOrderBumpSplit(grossCents: number) {
  if (!Number.isSafeInteger(grossCents) || grossCents <= 0) {
    return { creatorShareCents: 0, creahqShareCents: 0 };
  }
  const creatorShareCents = Math.floor(grossCents * 0.8);
  return {
    creatorShareCents,
    creahqShareCents: grossCents - creatorShareCents,
  };
}

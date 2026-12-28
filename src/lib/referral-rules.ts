/**
 * Zentrale, browser-sichere Regeln für das Empfehlungsprogramm.
 * 1 Gratis-Monat Pro für den Werber, sobald ein Freund Pro kauft ODER
 * 10 echte, nicht selbst erzeugte Verkäufe abschließt – maximal einmal pro Freund.
 */

export const REFERRAL_REQUIRED_SALES = 10;
export const REFERRAL_REWARD_DAYS = 30;
export const REFERRAL_CODE_RE = /^[A-Z0-9-]{4,24}$/;

export type ReferralSale = {
  orderId: string;
  sellerId: string;
  buyerId: string | null;
  qty: number;
  cardFingerprint?: string | null;
  buyerIp?: string | null;
};

export type ReferralIdentity = {
  referrerId: string;
  refereeId: string;
  referrerCardFingerprints?: readonly string[];
  referrerIps?: readonly string[];
};

function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/** Selbst-Empfehlung ist ungültig. */
export function isSelfReferral(referrerId: string, refereeId: string): boolean {
  return !referrerId || !refereeId || referrerId === refereeId;
}

/** Formatiert einen Empfehlungscode einheitlich. */
export function normalizeReferralCode(raw: unknown): string {
  return String(raw ?? "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
}

export function isValidReferralCode(raw: unknown): boolean {
  return REFERRAL_CODE_RE.test(normalizeReferralCode(raw));
}

/** Persönlicher Link (z. B. https://creahq.com/?ref=CODE). */
export function buildReferralLink(origin: string, code: string): string {
  const base = origin.replace(/\/+$/, "");
  return `${base}/?ref=${encodeURIComponent(normalizeReferralCode(code))}`;
}

export function buildReferralCode(userId: string): string {
  const base = String(userId ?? "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const slice = base.slice(0, 8);
  return `CR-${slice || "CREATOR"}`;
}

/**
 * Ein Verkauf zählt nur, wenn Verkäufer der eingeladene Freund ist und
 * Käufer, Verkäufer und Werber nicht dieselbe Person sind. Zusätzlich
 * werden Karten-Fingerprint und IP-Adresse gegen den Werber geprüft.
 */
export function isQualifyingReferralSale(sale: ReferralSale, identity: ReferralIdentity): boolean {
  if (!sale.orderId) return false;
  if (sale.sellerId !== identity.refereeId) return false;
  if (!sale.buyerId) return false;
  if (sale.buyerId === identity.refereeId) return false;
  if (sale.buyerId === identity.referrerId) return false;

  const fingerprint = clean(sale.cardFingerprint);
  if (fingerprint && (identity.referrerCardFingerprints ?? []).some((item) => clean(item) === fingerprint)) {
    return false;
  }
  const ip = clean(sale.buyerIp);
  if (ip && (identity.referrerIps ?? []).some((item) => clean(item) === ip)) {
    return false;
  }
  return true;
}

/** Summiert die Menge qualifizierender Verkäufe, je Bestellung nur einmal. */
export function countQualifyingReferralSales(sales: readonly ReferralSale[], identity: ReferralIdentity): number {
  const seenOrders = new Set<string>();
  let total = 0;
  for (const sale of sales) {
    if (!isQualifyingReferralSale(sale, identity)) continue;
    if (seenOrders.has(sale.orderId)) continue;
    seenOrders.add(sale.orderId);
    total += Math.max(1, Math.trunc(Number(sale.qty) || 1));
  }
  return total;
}

export type ReferralRewardDecision = {
  eligible: boolean;
  reason: "pro" | "sales" | null;
};

/**
 * Entscheidet, ob der Bonus fällig ist. `rewardGranted` sperrt jeden
 * weiteren Bonus (kein Doppel-Bonus, egal in welcher Reihenfolge).
 */
export function referralRewardDecision(input: {
  qualifyingSales: number;
  proPurchased: boolean;
  rewardGranted: boolean;
}): ReferralRewardDecision {
  if (input.rewardGranted) return { eligible: false, reason: null };
  if (input.proPurchased) return { eligible: true, reason: "pro" };
  if (Math.max(0, Math.floor(Number(input.qualifyingSales) || 0)) >= REFERRAL_REQUIRED_SALES) {
    return { eligible: true, reason: "sales" };
  }
  return { eligible: false, reason: null };
}

export function referralFriendStatus(input: {
  rewardGranted: boolean;
  rewardReason?: string | null;
  proPurchased: boolean;
  qualifyingSales: number;
}): string {
  if (input.rewardGranted) {
    return input.proPurchased || input.rewardReason === "pro"
      ? "Pro aktiv – Bonus gutgeschrieben"
      : "Bonus gutgeschrieben – 10 Verkäufe";
  }
  if (input.proPurchased) return "Pro aktiv – Bonus gutgeschrieben";
  const sales = Math.max(0, Math.floor(Number(input.qualifyingSales) || 0));
  if (sales > 0) return `${Math.min(sales, REFERRAL_REQUIRED_SALES)}/${REFERRAL_REQUIRED_SALES} Verkäufe`;
  return "Angemeldet";
}

/** Verlängert eine aktive Pro-Laufzeit um 30 Tage, sonst ab jetzt. */
export function extendProExpiry(currentExpiresAt: string | null, now = new Date()): string {
  const base =
    currentExpiresAt && Date.parse(currentExpiresAt) > now.getTime()
      ? new Date(currentExpiresAt)
      : now;
  return new Date(base.getTime() + REFERRAL_REWARD_DAYS * 86_400_000).toISOString();
}

export const DOWNLOAD_CONSENT_VERSION = "2027-01-services-v1";
export const DOWNLOAD_CONSENT_TEXT =
  "Ich verlange die sofortige Ausführung der Dienstleistung und bestätige, dass mein Widerrufsrecht mit Beginn der Leistungserbringung erlischt. Individuell angefertigte Leistungen sind vom Widerruf ausgenommen.";

/** Die Zustimmung muss aktiv und unvorgemerkt erteilt werden. */
export function hasDownloadConsent(waiverAccepted: unknown): boolean {
  return waiverAccepted === true;
}

export function sellerBlocksBuyer(blocks: { blocker_id: string; blocked_id: string }[], sellers: string[], buyer: string) {
  return blocks.some((block) => block.blocked_id === buyer && sellers.includes(block.blocker_id));
}

/** Allocate a discount in cents across eligible product lines, never other shops. */
export function allocateDiscount(lines: { seller_id: string; total: number }[], kind: "percent" | "fixed", amount: number, seller: string | null) {
  const eligible = lines.map((line) => !seller || line.seller_id === seller ? line.total : 0);
  const total = eligible.reduce((a, b) => a + b, 0);
  const target = kind === "percent" ? Math.floor(total * amount / 100) : Math.min(total, amount);
  let remaining = Math.max(0, target);
  let weight = total;
  return eligible.map((value) => {
    const discount = weight > 0 ? Math.min(value, Math.floor(remaining * value / weight)) : 0;
    remaining -= discount; weight -= value;
    return discount;
  });
}

export function requiresPayment(totalCents: number) { return totalCents > 0; }

export function remainingCredit(balance: number, spend: number) {
  if (!Number.isSafeInteger(balance) || !Number.isSafeInteger(spend) || spend < 0 || spend > balance) throw new Error("Ungültiger Guthabenbetrag.");
  return balance - spend;
}

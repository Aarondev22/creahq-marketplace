/**
 * Regeln für Auktionen auf CreaHQ.
 * - Aktion läuft zeitlich begrenzt.
 * - Mindestgebot = Startpreis; danach mindestens letztes Gebot + Mindestschritt.
 * - Gebote in den letzten 2 Minuten verlängern die Auktion um 2 Minuten (Anti-Sniping).
 * Alle Beträge sind ganze Cent.
 */

export const AUCTION_MIN_START_CENTS = 100;
export const AUCTION_MAX_START_CENTS = 10_000_000;
export const AUCTION_MIN_INCREMENT_CENTS = 50;
export const AUCTION_MAX_INCREMENT_CENTS = 100_000;
export const DEFAULT_AUCTION_INCREMENT_CENTS = 100;
export const AUCTION_DURATION_DAYS = [1, 3, 7, 14] as const;
export const AUCTION_MIN_DURATION_DAYS = 1;
export const AUCTION_MAX_DURATION_DAYS = 30;
export const AUCTION_ANTI_SNIPE_WINDOW_SECONDS = 120;
export const AUCTION_ANTI_SNIPE_EXTENSION_SECONDS = 120;

const DAY_MS = 86_400_000;

export function isAuctionDurationDays(value: unknown): value is number {
  const days = typeof value === "string" ? Number(value) : value;
  return (
    typeof days === "number" &&
    Number.isInteger(days) &&
    days >= AUCTION_MIN_DURATION_DAYS &&
    days <= AUCTION_MAX_DURATION_DAYS
  );
}

/** Prüft Startpreis, Mindestschritt und Laufzeit einer neuen Auktion. */
export function validateAuctionSetup(input: {
  startCents: number;
  incrementCents: number;
  durationDays: number;
}): string | null {
  if (!Number.isSafeInteger(input.startCents) || input.startCents < AUCTION_MIN_START_CENTS) {
    return "Der Startpreis einer Auktion muss mindestens 1,00 € betragen.";
  }
  if (input.startCents > AUCTION_MAX_START_CENTS) {
    return "Der Startpreis ist zu hoch.";
  }
  if (!Number.isSafeInteger(input.incrementCents) || input.incrementCents < AUCTION_MIN_INCREMENT_CENTS) {
    return "Der Mindestschritt muss mindestens 0,50 € betragen.";
  }
  if (input.incrementCents > AUCTION_MAX_INCREMENT_CENTS) {
    return "Der Mindestschritt ist zu hoch.";
  }
  if (!isAuctionDurationDays(input.durationDays)) {
    return `Die Laufzeit muss zwischen ${AUCTION_MIN_DURATION_DAYS} und ${AUCTION_MAX_DURATION_DAYS} Tagen liegen.`;
  }
  return null;
}

/** Ende der Auktion aus Laufzeit in Tagen. */
export function auctionEndsAt(durationDays: number, now = new Date()): Date {
  const days = isAuctionDurationDays(durationDays) ? Math.trunc(Number(durationDays)) : 7;
  return new Date(now.getTime() + days * DAY_MS);
}

/** Nächstes zulässiges Gebot: Startpreis ohne Gebot, sonst aktuelles Gebot + Mindestschritt. */
export function nextMinimumBidCents(input: {
  startCents: number;
  currentBidCents?: number | null;
  incrementCents: number;
}): number {
  const start = Math.max(0, Math.round(Number(input.startCents) || 0));
  const increment = Math.max(0, Math.round(Number(input.incrementCents) || 0));
  const current = input.currentBidCents ?? null;
  if (current === null || current <= 0) return start;
  return Math.round(current) + increment;
}

/** Prüft ein Gebot gegen Startpreis, aktuelles Höchstgebot, Laufzeit und Verkäuferregel. */
export function validateBidAmount(input: {
  amountCents: number;
  startCents: number;
  currentBidCents?: number | null;
  incrementCents: number;
  endsAt: string | Date;
  now?: Date;
  isSeller?: boolean;
}): string | null {
  const now = input.now ?? new Date();
  if (input.isSeller) return "Du kannst bei deiner eigenen Auktion nicht bieten.";
  const endsAtMs = new Date(input.endsAt).getTime();
  if (!Number.isFinite(endsAtMs)) return "Diese Auktion hat kein gültiges Enddatum.";
  if (endsAtMs <= now.getTime()) return "Diese Auktion ist bereits beendet.";
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
    return "Bitte gib ein gültiges Gebot in Cent an.";
  }
  const minimum = nextMinimumBidCents({
    startCents: input.startCents,
    currentBidCents: input.currentBidCents,
    incrementCents: input.incrementCents,
  });
  if (input.amountCents < minimum) {
    return `Das Mindestgebot beträgt ${(minimum / 100).toFixed(2).replace(".", ",")} €.`;
  }
  return null;
}

/** Berechnet das neue Ende nach einem Gebot (Anti-Sniping in den letzten 2 Minuten). */
export function extendedAuctionEndsAt(endsAt: string | Date, now = new Date()): Date {
  const end = new Date(endsAt);
  if (!Number.isFinite(end.getTime())) return now;
  const remainingMs = end.getTime() - now.getTime();
  if (remainingMs > 0 && remainingMs < AUCTION_ANTI_SNIPE_WINDOW_SECONDS * 1000) {
    return new Date(now.getTime() + AUCTION_ANTI_SNIPE_EXTENSION_SECONDS * 1000);
  }
  return end;
}

export type AuctionPhase = "live" | "ended";

export function auctionPhase(endsAt: string | Date | null | undefined, now = new Date()): AuctionPhase {
  if (!endsAt) return "ended";
  const end = new Date(endsAt).getTime();
  return Number.isFinite(end) && end > now.getTime() ? "live" : "ended";
}

/** Kurze Zeitangabe für Countdown-Anzeigen. */
export function formatTimeLeft(endsAt: string | Date | null | undefined, now = new Date()): string {
  if (!endsAt) return "Beendet";
  const diff = new Date(endsAt).getTime() - now.getTime();
  if (!Number.isFinite(diff) || diff <= 0) return "Beendet";
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days} T ${hours} Std`;
  if (hours > 0) return `${hours} Std ${minutes} Min`;
  if (minutes > 0) return `${minutes} Min ${seconds} Sek`;
  return `${seconds} Sek`;
}

/** Prüft, ob der Aufrufer die beendete Auktion bezahlen darf. */
export function validateAuctionCheckout(input: {
  saleType: string;
  endsAt: string | Date | null;
  currentBidCents: number | null;
  currentBidderId: string | null;
  soldAt: string | null;
  userId: string;
  now?: Date;
}): string | null {
  if (input.saleType !== "auction") return "Dieses Produkt ist keine Auktion.";
  if (input.soldAt) return "Diese Auktion wurde bereits bezahlt.";
  if (!input.endsAt || auctionPhase(input.endsAt, input.now) === "live") {
    return "Diese Auktion läuft noch. Du kannst erst nach dem Ende bezahlen.";
  }
  if (!input.currentBidderId || !input.currentBidCents) {
    return "Diese Auktion hat kein Gebot erhalten.";
  }
  if (input.currentBidderId !== input.userId) {
    return "Nur der Höchstbieter kann diese Auktion bezahlen.";
  }
  return null;
}

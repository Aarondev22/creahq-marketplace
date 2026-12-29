export const FORBIDDEN_PRODUCT_REASONS = ["illegal_goods", "sexual_content"] as const;
export const SHOP_WARNING_HOURS = 24;
export const INSULT_WARNING_LIMIT = 3;

export type ReportEnforcement =
  | { action: "dismiss"; requestedBlock: false }
  | { action: "block_and_delete_listing"; requestedBlock: true }
  | { action: "warn_shop"; deadlineHours: number }
  | { action: "warn_insult"; warningLimit: number }
  | { action: "manual"; requestedBlock: boolean };

export type ReportEnforcementContext = {
  targetType?: string | null;
  reason?: string | null;
};

/**
 * Entscheidet deterministisch, was nach einer KI-Prüfung passiert.
 * Die KI klassifiziert nur; die Regeln hier entscheiden über Sperre, Warnung oder Handarbeit.
 * - Verbotene Produkte: nur Ziel "listing", nur erlaubte Gründe und KI-Bestätigung -> sofort sperren und löschen.
 * - Shop-Verstoß: Warnung mit 24 Stunden Frist.
 * - Beleidigung: Verwarnung ohne Frist; die dritte Verwarnung sperrt das Konto.
 * - Alles andere (z. B. Urheberrecht) bleibt manuell.
 */
export function decideReportEnforcement(
  rawAction: unknown,
  context: ReportEnforcementContext = {},
): ReportEnforcement {
  const action = typeof rawAction === "string" ? rawAction : "";
  const targetType = (context.targetType ?? "").trim().toLowerCase();
  const reason = (context.reason ?? "").trim().toLowerCase();
  const forbiddenReason = (FORBIDDEN_PRODUCT_REASONS as readonly string[]).includes(reason);

  if (action === "dismiss") return { action: "dismiss", requestedBlock: false };

  if (action === "forbidden_product" || action === "block_listing") {
    if (targetType === "listing" && forbiddenReason) {
      return { action: "block_and_delete_listing", requestedBlock: true };
    }
    return { action: "manual", requestedBlock: action === "block_listing" };
  }

  if (action === "shop_violation") {
    if (targetType === "shop") return { action: "warn_shop", deadlineHours: SHOP_WARNING_HOURS };
    return { action: "manual", requestedBlock: false };
  }

  if (action === "insult") return { action: "warn_insult", warningLimit: INSULT_WARNING_LIMIT };

  return { action: "manual", requestedBlock: false };
}

/** 1. und 2. Verwarnung warnen, ab der 3. Verwarnung wird das Konto gesperrt. */
export function planInsultWarning(
  activeWarnings: number,
  limit: number = INSULT_WARNING_LIMIT,
): { action: "warn" | "block"; warningNumber: number } {
  const safeLimit = Math.max(1, Math.trunc(limit));
  const next = Math.max(0, Math.trunc(activeWarnings)) + 1;
  return next >= safeLimit ? { action: "block", warningNumber: next } : { action: "warn", warningNumber: next };
}

/** Fristende einer Shop-Warnung (Standard: 24 Stunden nach dem Start). */
export function shopWarningDeadline(
  base: Date | string | number = Date.now(),
  hours: number = SHOP_WARNING_HOURS,
): string {
  const start = base instanceof Date ? base.getTime() : typeof base === "number" ? base : Date.parse(base);
  const safeStart = Number.isFinite(start) ? start : Date.now();
  return new Date(safeStart + Math.max(0, hours) * 3_600_000).toISOString();
}

export type ShopContentFields = {
  display_name?: unknown;
  handle?: unknown;
  bio?: unknown;
  avatar_url?: unknown;
  banner_url?: unknown;
  shop_imprint?: unknown;
  shop_theme?: unknown;
  shop_badges?: unknown;
};

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, stableValue(item)]),
    );
  }
  return value ?? null;
}

/** Stabiler Fingerabdruck der sichtbaren Shop-Inhalte, browser-sicher und ohne Zufall. */
export function shopContentFingerprint(profile: ShopContentFields): string {
  const payload = JSON.stringify(
    stableValue({
      display_name: profile.display_name ?? null,
      handle: profile.handle ?? null,
      bio: profile.bio ?? null,
      avatar_url: profile.avatar_url ?? null,
      banner_url: profile.banner_url ?? null,
      shop_imprint: profile.shop_imprint ?? null,
      shop_theme: profile.shop_theme ?? null,
      shop_badges: profile.shop_badges ?? null,
    }),
  );
  let hash = 2166136261;
  for (let index = 0; index < payload.length; index += 1) {
    hash ^= payload.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** Prüft abgelaufene Shop-Warnungen: Inhalt geändert -> erledigt, sonst Shop sperren. */
export function evaluateShopWarning(input: {
  contentHash: string | null | undefined;
  currentHash: string | null | undefined;
  deadlineAt: string | null | undefined;
  now?: number;
}): "pending" | "resolved" | "block" {
  const now = input.now ?? Date.now();
  const deadline = input.deadlineAt ? Date.parse(input.deadlineAt) : Number.NaN;
  if (Number.isFinite(deadline) && deadline > now) return "pending";
  // Shop existiert nicht mehr: nichts zu sperren.
  if (!input.currentHash) return "resolved";
  if ((input.contentHash ?? "") !== input.currentHash) return "resolved";
  return "block";
}

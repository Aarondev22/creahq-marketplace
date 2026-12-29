export const RESERVED_SYSTEM_NAMES = [
  "creahq",
  "crea hq",
  "creahq_official",
  "creahq support",
  "creahq admin",
  "official",
  "support",
  "moderation",
  "moderator",
  "admin",
  "administrator",
  "team",
  "security",
  "payments",
  "stripe",
  "lovable",
] as const;

const CONFUSABLES: Record<string, string> = {
  а: "a", в: "b", е: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x",
  і: "i", ј: "j", ѕ: "s", ę: "e", ē: "e", ė: "e", ø: "o", ł: "l", 1: "l", 0: "o", "$": "s", "@": "a",
};

/** Entfernt Leer-, Trenn- und Sonderzeichen sowie Unicode-Varianten. */
export function normalizeReservedName(value: string): string {
  const lowered = String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200b-\u200d\u0300-\u036f]/g, "")
    .replace(/[ß]/g, "ss");
  return [...lowered].map((char) => CONFUSABLES[char] ?? char).join("").replace(/[^a-z0-9]/g, "");
}

const RESERVED_COMPACT = RESERVED_SYSTEM_NAMES.map((name) => normalizeReservedName(name));

export function isReservedSystemName(value: string) {
  const compact = normalizeReservedName(value);
  if (!compact) return false;
  return RESERVED_COMPACT.some((reserved) => compact === reserved || compact.includes(reserved));
}

export const RESERVED_SYSTEM_NAME_ERROR = "Dieser Name ist für das CreaHQ-System reserviert.";

/** Nur Founder dürfen CreaHQ- und Plattformnamen verwenden. */
export function canUseReservedSystemNames(roles: readonly string[]) {
  return roles.includes("founder");
}

export function validateOfferAction(action: unknown): "accept" | "decline" | "withdraw" {
  if (action !== "accept" && action !== "decline" && action !== "withdraw") throw new Error("Ungültige Angebotsaktion.");
  return action;
}

export function canManageRole(roles: string[], role: string) {
  return roles.includes("founder") || (roles.includes("admin") && role !== "founder" && role !== "admin");
}

export const USER_ROLES = ["buyer", "seller", "admin", "founder", "beta_tester"] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** Prüft eine Rollenänderung durch Admin/Founder und wirft bei unerlaubter Eskalation. */
export function validateRoleChange(input: {
  callerRoles: string[];
  actorId: string;
  targetUserId: string;
  role: string;
  action: string;
}): { role: UserRole; action: "add" | "remove" } {
  if (!USER_ROLES.includes(input.role as UserRole)) throw new Error("Ungültige Rolle.");
  if (input.action !== "add" && input.action !== "remove") throw new Error("Ungültige Aktion.");
  const role = input.role as UserRole;
  const action = input.action;
  if (!canManageRole(input.callerRoles, role)) {
    throw new Error("Du darfst diese Rolle nicht verwalten.");
  }
  if (role === "founder" && !input.callerRoles.includes("founder")) {
    throw new Error("Nur Founder dürfen Founder-Rollen vergeben oder entziehen.");
  }
  if (input.targetUserId === input.actorId && action === "remove" && (role === "admin" || role === "founder")) {
    throw new Error("Du kannst dir Admin/Founder nicht selbst entziehen.");
  }
  if (input.targetUserId === input.actorId && action === "add" && (role === "admin" || role === "founder")) {
    throw new Error("Du kannst dir Admin/Founder nicht selbst zuweisen.");
  }
  return { role, action };
}

/** CSS-Deklarationen, die geschützte Shop-Bereiche (Impressum, Shop-Kopf, Kauf-Buttons) unsichtbar machen oder überdecken. */
const HIDDEN_SHOP_CSS: RegExp[] = [
  /^\s*display\s*:\s*none\b/i,
  /^\s*visibility\s*:\s*(?:hidden|collapse)\b/i,
  /^\s*opacity\s*:\s*(?:0+(?:\.0+)?|\.0+)\s*(?:!important\s*)?$/i,
  /^\s*pointer-events\s*:\s*none\b/i,
  /^\s*content-visibility\s*:\s*hidden\b/i,
  /^\s*position\s*:\s*(?:fixed|sticky)\b/i,
  /^\s*z-index\s*:/i,
  /^\s*inset\s*:\s*0\b/i,
  /^\s*clip-path\s*:/i,
  /^\s*transform\s*:\s*scale\(\s*0+(?:\.0+)?\s*(?:,[^)]*)?\)\s*(?:!important\s*)?$/i,
  /^\s*mask(?:-image)?\s*:/i,
  /^\s*filter\s*:\s*opacity\(\s*0+(?:\.0+)?\s*\)\s*(?:!important\s*)?$/i,
];

/** true, wenn eine CSS-Deklaration Inhalte unsichtbar macht oder überlagert. */
export function isHiddenShopCssDeclaration(declaration: string): boolean {
  return HIDDEN_SHOP_CSS.some((pattern) => pattern.test(String(declaration ?? "")));
}

export function trustedCheckoutOrigin(url: string) {
  const origin = new URL(url).origin;
  const host = new URL(origin).hostname;
  if (origin === "http://localhost:8080" || origin === "https://creahq.lovable.app" ||
    origin === "https://id-preview--85752644-7267-4aff-b75a-b3ba7592993d.lovable.app") return origin;
  if (host === "localhost" && new URL(origin).protocol === "http:") return origin;
  throw new Error("Unzulässige Zahlungsadresse.");
}

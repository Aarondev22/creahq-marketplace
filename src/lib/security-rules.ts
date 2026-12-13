export const RESERVED_SYSTEM_NAMES = [
  "creahq",
  "admin",
  "administrator",
  "support",
  "team",
  "moderator",
] as const;

export function isReservedSystemName(value: string) {
  const normalized = value.normalize("NFKC").trim().toLocaleLowerCase("de-DE");
  return RESERVED_SYSTEM_NAMES.includes(normalized as (typeof RESERVED_SYSTEM_NAMES)[number]);
}

export const RESERVED_SYSTEM_NAME_ERROR = "Dieser Name ist für das CreaHQ-System reserviert.";

export function canUseReservedSystemNames(roles: readonly string[]) {
  return roles.includes("founder") || roles.includes("admin");
}

export function validateOfferAction(action: unknown): "accept" | "decline" | "withdraw" {
  if (action !== "accept" && action !== "decline" && action !== "withdraw") throw new Error("Ungültige Angebotsaktion.");
  return action;
}

export function canManageRole(roles: string[], role: string) {
  return roles.includes("founder") || (roles.includes("admin") && role !== "founder" && role !== "admin");
}

export function trustedCheckoutOrigin(url: string) {
  const origin = new URL(url).origin;
  const host = new URL(origin).hostname;
  if (origin === "http://localhost:8080" || origin === "https://creahq.lovable.app" ||
    origin === "https://id-preview--85752644-7267-4aff-b75a-b3ba7592993d.lovable.app") return origin;
  if (host === "localhost" && new URL(origin).protocol === "http:") return origin;
  throw new Error("Unzulässige Zahlungsadresse.");
}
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
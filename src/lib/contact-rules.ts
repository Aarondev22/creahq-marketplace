export type ContactStatus = "new" | "chat" | "closed";

/** Status eines Kontakt-Anliegens; fällt auf "new" zurück, wenn die Spalte fehlt. */
export function normalizeContactStatus(status: unknown, handled: boolean): ContactStatus {
  if (status === "new" || status === "chat" || status === "closed") return status;
  return handled ? "closed" : "new";
}

export type ContactInput = {
  name?: unknown;
  email?: unknown;
  message?: unknown;
  website?: unknown;
  startedAt?: unknown;
};

export type ContactValidationResult =
  | { ok: true; value: { name: string; email: string; message: string } }
  | { ok: false; error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateContactInput(
  input: ContactInput,
  now = Date.now(),
): ContactValidationResult {
  const name = String(input.name ?? "").trim();
  const email = String(input.email ?? "").trim().toLowerCase();
  const message = String(input.message ?? "").trim();
  const honeypot = String(input.website ?? "").trim();

  if (honeypot) return { ok: false, error: "Deine Nachricht konnte nicht gesendet werden." };
  if (name.length < 1 || name.length > 100) {
    return { ok: false, error: "Bitte gib deinen Namen an (maximal 100 Zeichen)." };
  }
  if (email.length > 255 || !EMAIL_RE.test(email)) {
    return { ok: false, error: "Bitte gib eine gültige E-Mail-Adresse an." };
  }
  if (message.length < 5 || message.length > 4000) {
    return { ok: false, error: "Die Nachricht muss zwischen 5 und 4.000 Zeichen lang sein." };
  }
  const startedAt = Number(input.startedAt);
  if (!Number.isFinite(startedAt) || startedAt <= 0) {
    return { ok: false, error: "Das Formular konnte nicht geprüft werden. Bitte lade die Seite neu." };
  }
  const elapsed = now - startedAt;
  if (elapsed < 1500) {
    return { ok: false, error: "Bitte warte einen Moment und sende das Formular dann erneut." };
  }
  if (elapsed > 24 * 60 * 60 * 1000) {
    return { ok: false, error: "Das Formular ist abgelaufen. Bitte lade die Seite neu." };
  }
  return { ok: true, value: { name, email, message } };
}

function hash32(value: string, seed: number): number {
  let hash = seed >>> 0;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Deterministische UUID für das Rate-Limit, ohne E-Mail oder IP im Klartext zu speichern. */
export function contactRateLimitSubject(identifier: string): string {
  const hex = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35]
    .map((seed) => hash32(identifier, seed).toString(16).padStart(8, "0"))
    .join("")
    .slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// Hilfsregeln für Shop-/Rabattcodes: verhindert kurze, erratbare Custom-Codes.
export const SHOP_CODE_MIN_LENGTH = 6;
export const SHOP_CODE_MAX_LENGTH = 40;

const SHOP_CODE_RE = /^[A-Z0-9-]+$/;

export type ShopCodeValidation = { ok: true } | { ok: false; error: string };

export function validateShopCode(code: string): ShopCodeValidation {
  const value = String(code ?? "").trim().toUpperCase();
  if (!value) return { ok: true }; // leer = automatisch generiert
  if (value.length < SHOP_CODE_MIN_LENGTH) {
    return { ok: false, error: `Der Code muss mindestens ${SHOP_CODE_MIN_LENGTH} Zeichen lang sein.` };
  }
  if (value.length > SHOP_CODE_MAX_LENGTH) {
    return { ok: false, error: `Der Code darf höchstens ${SHOP_CODE_MAX_LENGTH} Zeichen lang sein.` };
  }
  if (!SHOP_CODE_RE.test(value)) {
    return { ok: false, error: "Der Code darf nur Buchstaben, Zahlen und Bindestriche enthalten." };
  }
  // Entropie: mindestens 3 verschiedene Zeichen und nicht nur ein wiederholtes Muster.
  const distinct = new Set(value.replace(/-/g, "")).size;
  if (distinct < 3) {
    return { ok: false, error: "Der Code ist zu einfach. Wähle eine weniger erratbare Kombination." };
  }
  if (/^(.)\1+$/.test(value.replace(/-/g, ""))) {
    return { ok: false, error: "Der Code ist zu einfach. Wähle eine weniger erratbare Kombination." };
  }
  return { ok: true };
}
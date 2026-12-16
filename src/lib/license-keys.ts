const LICENSE_KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Formatiert 12 Zufallsbytes als Lizenzschlüssel im Format CREA-XXXX-XXXX-XXXX. */
export function formatLicenseKey(bytes: ArrayLike<number>): string {
  const chars = Array.from({ length: 12 }, (_, index) => {
    const value = Math.abs(Math.trunc(Number(bytes[index] ?? index))) % LICENSE_KEY_ALPHABET.length;
    return LICENSE_KEY_ALPHABET[value];
  });
  return `CREA-${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}

/** Erzeugt einen eindeutigen Lizenzschlüssel mit kryptografisch sicherem Zufall. */
export function generateLicenseKey(): string {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  return formatLicenseKey(bytes);
}

export function isLicenseKeyFormat(value: string): boolean {
  return /^CREA-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/.test(value);
}

/** Erzeugt einen Schlüssel und wiederholt bei Kollisionen mit vorhandenen Schlüsseln. */
export async function generateUniqueLicenseKey(
  isTaken: (key: string) => Promise<boolean>,
  maxAttempts = 8,
): Promise<string> {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const key = generateLicenseKey();
    if (!(await isTaken(key))) return key;
  }
  throw new Error("Lizenzschlüssel konnte nicht eindeutig erzeugt werden.");
}

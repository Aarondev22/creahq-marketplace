/**
 * Regeln für optionale externe Download-Links (Google Drive / GitHub).
 * Nur https und bekannte Hosts, keine Kurzlinks, keine Zugangsdaten in der URL.
 */

export const EXTERNAL_DOWNLOAD_HOSTS = [
  "drive.google.com",
  "github.com",
  "raw.githubusercontent.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
] as const;

export type ExternalDownloadProvider = "google_drive" | "github";

const SHORTENER_HOSTS = new Set([
  "bit.ly",
  "t.co",
  "goo.gl",
  "tinyurl.com",
  "is.gd",
  "ow.ly",
  "cutt.ly",
  "rb.gy",
  "shorturl.at",
  "buff.ly",
  "drive.co",
  "gdrive.link",
]);

export function detectExternalDownloadProvider(rawUrl: unknown): ExternalDownloadProvider | null {
  const value = String(rawUrl ?? "").trim();
  if (!/^https:\/\//i.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (host === "drive.google.com") return "google_drive";
  if (
    host === "github.com" ||
    host === "raw.githubusercontent.com" ||
    host === "objects.githubusercontent.com" ||
    host === "release-assets.githubusercontent.com"
  ) {
    return "github";
  }
  return null;
}

export function isValidExternalDownloadUrl(rawUrl: unknown): boolean {
  const value = String(rawUrl ?? "").trim();
  if (!value || value.length > 2000) return false;
  if (!/^https:\/\//i.test(value)) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  if (url.port && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  if (SHORTENER_HOSTS.has(host)) return false;
  if (!(EXTERNAL_DOWNLOAD_HOSTS as readonly string[]).includes(host)) return false;
  return url.pathname.length > 1;
}

export function externalDownloadProviderLabel(provider: ExternalDownloadProvider | string | null | undefined): string {
  if (provider === "google_drive") return "Google Drive";
  if (provider === "github") return "GitHub";
  return "Externer Anbieter";
}

export function externalDownloadNotice(rawUrl: unknown): string {
  const label = externalDownloadProviderLabel(detectExternalDownloadProvider(rawUrl));
  return `Externer Download (${label}) – nicht direkt bei CreaHQ gespeichert`;
}

export type ExternalLinkInput = {
  url: string;
  confirmedPublic: boolean;
  confirmedAvailable12Months: boolean;
};

/** Client- und Serverseitige Validierung inklusive Pflicht-Checkboxen. */
export function validateExternalDownloadInput(input: ExternalLinkInput): string | null {
  const url = String(input.url ?? "").trim();
  if (!url) return "Bitte einen externen Download-Link angeben.";
  if (!isValidExternalDownloadUrl(url)) {
    return "Ungültiger Link: Nur https:// von drive.google.com, github.com oder raw.githubusercontent.com (keine Kurzlinks).";
  }
  if (!input.confirmedPublic) return "Bitte bestätige, dass der Link freigegeben und ohne Login abrufbar ist.";
  if (!input.confirmedAvailable12Months) return "Bitte bestätige, dass der Link mindestens 12 Monate verfügbar bleibt.";
  return null;
}

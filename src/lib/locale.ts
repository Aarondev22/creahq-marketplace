export const supportedLanguages = [
  { code: "de", label: "Deutsch" },
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
  { code: "es", label: "Español" },
  { code: "zh-CN", label: "简体中文" },
  { code: "ja", label: "日本語" },
  { code: "hi", label: "हिन्दी" },
] as const;

export type LanguageCode = (typeof supportedLanguages)[number]["code"];

const LANGUAGE_STORAGE_KEY = "creahq:lang";
const supportedCodes = new Set<string>(supportedLanguages.map(({ code }) => code));

export function resolveLanguage(locale: string): LanguageCode | null {
  const normalized = locale.trim().toLowerCase().replaceAll("_", "-");
  if (supportedCodes.has(normalized)) {
    return supportedLanguages.find(({ code }) => code.toLowerCase() === normalized)!.code;
  }
  if (normalized === "zh" || normalized.startsWith("zh-")) return "zh-CN";
  const baseLanguage = normalized.split("-")[0];
  return supportedLanguages.find(({ code }) => code.toLowerCase() === baseLanguage)?.code ?? null;
}

export function getInitialLanguage(): LanguageCode {
  if (typeof window === "undefined") return "de";
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved) return resolveLanguage(saved) ?? "de";
  } catch {
    // Browser language remains available when storage is disabled.
  }
  for (const locale of window.navigator.languages) {
    const language = resolveLanguage(locale);
    if (language) return language;
  }
  return resolveLanguage(window.navigator.language) ?? "de";
}

export function setLanguage(language: LanguageCode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Keep the current page language even when browser storage is disabled.
  }
  document.documentElement.lang = language;
  window.dispatchEvent(new CustomEvent("creahq:lang-change", { detail: { lang: language } }));
}

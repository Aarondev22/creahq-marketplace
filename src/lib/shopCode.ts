// Custom HTML/CSS is limited to active Pro shops.
export type ShopCode = { html: string; css: string };

const s = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

export function parseShopCode(raw: unknown, isPro: boolean): ShopCode {
  if (!isPro) return { html: "", css: "" };
  const record = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { html: s(record.customHtml, 20000), css: s(record.customCss, 20000) };
}

/** Builds an isolated document without scripts, forms, input fields or navigation. */
export function buildSandboxDoc(html: string, css: string): string {
  const unsafeLoginMarkup = /<\s*(form|input|button|select|textarea)\b/i.test(html);
  const fakeBrandLogin = /(?:creahq[\s\S]{0,120}(?:login|anmeld|passwort|password|kennwort)|(?:login|anmeld|passwort|password|kennwort)[\s\S]{0,120}creahq)/i.test(html);
  const credentialLanguage = /\b(?:login|anmeld(?:ung|en)|passwort|password|kennwort|einloggen|sign[ -]?in)\b/i.test(html);
  const credentialUi = /\b(?:e-?mail|benutzername|username|zugangsdaten|formular|form|input|field|submit)\b/i.test(html);
  const fakeCredentialForm = credentialLanguage && credentialUi;
  const fakeProBadge = /\b(?:creahq\s*pro|pro[-_\s]+(?:creator|badge)|(?:geprüfter|verified)\s+creator)\b/i.test(`${html}\n${css}`);
  const sourceHtml = unsafeLoginMarkup || fakeBrandLogin || fakeCredentialForm || fakeProBadge
    ? "<p>Dieser Shop-Inhalt wurde aus Sicherheitsgründen nicht angezeigt.</p>"
    : html;
  const cleanHtml = sourceHtml
    .replace(/<\s*(script|form|iframe|object|embed|input|button|select|textarea)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|form|iframe|object|embed|input|button|select|textarea)\b[^>]*\/?\s*>/gi, "")
    .replace(/\s(?:on[a-z]+|action|formaction|contenteditable|autofocus|srcdoc|href|target)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  const cleanCss = css
    .replace(/@import[^;]*;?/gi, "")
    .replace(/<\/style/gi, "")
    .replace(/url\((?!\s*["']?https:)[^)]*\)/gi, "none");
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src data:; form-action 'none'; base-uri 'none'"><style>body{margin:0;padding:16px;font-family:system-ui,sans-serif}${cleanCss}</style></head><body>${cleanHtml}</body></html>`;
}

export const CODE_CHEATSHEET = [
  { label: "Überschrift", code: "<h2>Willkommen!</h2>" },
  { label: "Text", code: "<p>Alles handgemacht.</p>" },
  { label: "Bild", code: '<img src="https://..." width="300">' },
  { label: "Animation: Zoom", code: "@keyframes zoom{from{transform:scale(.9)}to{transform:scale(1)}}\nh2{animation:zoom 1s ease}" },
  { label: "Animation: Pop", code: "@keyframes pop{50%{transform:scale(1.1)}}\n.pop{animation:pop .6s ease}" },
  { label: "Animation: Slide", code: "@keyframes slide{from{transform:translateY(20px);opacity:0}}\np{animation:slide .8s ease}" },
];

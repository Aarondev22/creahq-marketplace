// Custom HTML/CSS is limited to active Pro shops and to the shop content canvas.
import { isHiddenShopCssDeclaration } from "@/lib/security-rules";

export type ShopCode = { html: string; css: string };

export const SHOP_CANVAS_SELECTOR = ".shop-custom-canvas";

const s = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

export function parseShopCode(raw: unknown, isPro: boolean): ShopCode {
  if (!isPro) return { html: "", css: "" };
  const record = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { html: s(record.customHtml, 20000), css: s(record.customCss, 20000) };
}

const BLOCKED_SELECTOR = /(^|[\s>+~,(])(?:html|body|:root|\*)(?=$|[\s>+~,.:#\[])/i;
const BLOCKED_PROPERTY = /(?:position\s*:\s*(?:fixed|sticky)|z-index\s*:\s*\d+|inset\s*:\s*0|place-content\s*:\s*center)/i;

/** Entfernt Regeln, die außerhalb der Shop-Inhaltsfläche wirken oder sie überlagern könnten. */
export function sanitizeShopCss(css: string): string {
  const withoutComments = String(css ?? "").replace(/\/\*[\s\S]*?\*\//g, "");
  const withoutAt = withoutComments
    .replace(/@import[^;]*;?/gi, "")
    .replace(/@charset[^;]*;?/gi, "")
    .replace(/@namespace[^;]*;?/gi, "")
    .replace(/expression\s*\(/gi, "(")
    .replace(/url\(\s*(?!["']?https:)[^)]*\)/gi, "none");
  let result = "";
  let index = 0;
  while (index < withoutAt.length) {
    const open = withoutAt.indexOf("{", index);
    if (open === -1) break;
    const prelude = withoutAt.slice(index, open).trim();
    // Nested blocks (e.g. @media / @keyframes) get balanced braces.
    let depth = 1;
    let cursor = open + 1;
    while (cursor < withoutAt.length && depth > 0) {
      const char = withoutAt[cursor];
      if (char === "{") depth += 1;
      else if (char === "}") depth -= 1;
      cursor += 1;
    }
    const body = withoutAt.slice(open + 1, cursor - 1);
    index = cursor;
    if (!prelude) continue;
    if (prelude.startsWith("@")) {
      const name = prelude.slice(1).split(/\s+/)[0]?.toLowerCase() ?? "";
      if (name === "keyframes" || name === "-webkit-keyframes") {
        if (!BLOCKED_PROPERTY.test(body)) result += `${prelude}{${body}}`;
      } else if (name === "media" || name === "supports") {
        const inner = sanitizeShopCss(body);
        if (inner.trim()) result += `${prelude}{${inner}}`;
      }
      continue;
    }
    const declarations = body
      .split(";")
      .map((part) => part.trim())
      .filter(
        (part) =>
          part &&
          !BLOCKED_PROPERTY.test(part) &&
          !isHiddenShopCssDeclaration(part) &&
          !/behavior\s*:|-moz-binding/i.test(part),
      )
      .join(";");
    if (!declarations) continue;
    const selectors = prelude
      .split(",")
      .map((selector) => selector.trim())
      .filter((selector) => selector && !BLOCKED_SELECTOR.test(selector));
    if (!selectors.length) continue;
    const scoped = selectors.map((selector) =>
      selector.startsWith(SHOP_CANVAS_SELECTOR) ? selector : `${SHOP_CANVAS_SELECTOR} ${selector}`,
    );
    result += `${scoped.join(",")}{${declarations}}`;
  }
  return result;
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
  const cleanCss = sanitizeShopCss(css).replace(/<\/style/gi, "");
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src data:; form-action 'none'; base-uri 'none'"><style>html,body{margin:0;padding:0;background:transparent}body{font-family:system-ui,sans-serif}${SHOP_CANVAS_SELECTOR}{padding:16px}${cleanCss}@media (prefers-reduced-motion: reduce){${SHOP_CANVAS_SELECTOR} *,${SHOP_CANVAS_SELECTOR} *::before,${SHOP_CANVAS_SELECTOR} *::after{animation:none!important;transition:none!important}}</style></head><body><main data-shop-canvas="true" class="shop-custom-canvas">${cleanHtml}</main></body></html>`;
}

export const CODE_CHEATSHEET = [
  { label: "Überschrift", code: "<h2>Willkommen!</h2>" },
  { label: "Text", code: "<p>Alles handgemacht.</p>" },
  { label: "Bild", code: '<img src="https://..." width="300">' },
  { label: "Animation: Einblenden", code: "@keyframes fade{from{opacity:0}to{opacity:1}}\nh2{animation:fade .6s ease}" },
];

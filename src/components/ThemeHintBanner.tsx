import { useEffect, useState } from "react";
import { Palette } from "lucide-react";

const LS_KEY = "creahq:theme-hint-seen";

/** Dezenter Hinweis auf der Startseite: öffnet den Theme-Wechsler in den Einstellungen. */
export function ThemeHintBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(LS_KEY)) {
        const timer = window.setTimeout(() => setVisible(true), 600);
        return () => window.clearTimeout(timer);
      }
    } catch { /* noop */ }
  }, []);

  if (!visible) return null;

  function openThemeSwitcher() {
    try { localStorage.setItem(LS_KEY, "1"); } catch { /* noop */ }
    setVisible(false);
    window.dispatchEvent(new CustomEvent("creahq:open-settings", { detail: { section: "brightness" } }));
  }

  return (
    <button
      type="button"
      onClick={openThemeSwitcher}
      aria-label="Hintergrund und Farben ändern"
      title="Hintergrund und Farben ändern"
      className="fixed bottom-4 right-4 z-40 inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-sm font-semibold text-brand-ink shadow-lg transition-colors hover:border-brand hover:text-brand"
    >
      <Palette className="h-4 w-4 text-brand" />
      <span className="hidden sm:inline">Theme</span>
    </button>
  );
}

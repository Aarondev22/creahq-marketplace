import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Palette } from "lucide-react";

const LS_KEY = "creahq:theme-hint-seen";

/** Einmaliger Hinweis auf der Startseite: Hintergrund und Farben lassen sich in den Einstellungen ändern. */
export function ThemeHintBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(LS_KEY)) {
        const timer = window.setTimeout(() => setVisible(true), 400);
        return () => window.clearTimeout(timer);
      }
    } catch { /* noop */ }
  }, []);

  function dismiss() {
    try { localStorage.setItem(LS_KEY, "1"); } catch { /* noop */ }
    setVisible(false);
  }

  function openThemeSwitcher() {
    dismiss();
    window.dispatchEvent(new CustomEvent("creahq:open-settings", { detail: { section: "brightness" } }));
  }

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ y: -32, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -32, opacity: 0 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="pointer-events-none fixed inset-x-0 top-3 z-[70] flex justify-center px-3"
        >
          <div
            role="dialog"
            aria-label="Hinweis zu Hintergrund und Farben"
            className="pointer-events-auto w-full max-w-xl rounded-2xl border border-brand/30 bg-card p-4 shadow-2xl shadow-brand/15 sm:p-5"
          >
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
                <Palette className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-base font-black text-brand-ink">Hintergrund gefällt dir nicht?</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  In den Einstellungen kannst du Helligkeit, Farben und Hintergrundmotive ändern.
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={openThemeSwitcher}
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground transition hover:opacity-90"
              >
                Zum Theme-Wechsler
              </button>
              <button
                type="button"
                onClick={dismiss}
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-border px-5 text-sm font-bold text-brand-ink transition hover:border-brand"
              >
                Verstanden
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

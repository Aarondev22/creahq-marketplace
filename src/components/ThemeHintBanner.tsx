import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Palette } from "lucide-react";

const LS_KEY = "creahq:theme-hint-seen";

/** Einmaliger Hinweis auf der Startseite: Hintergrund und Farben lassen sich in den Einstellungen ändern. */
export function ThemeHintBanner() {
  const [visible, setVisible] = useState(false);
  const [topOffset, setTopOffset] = useState(56);

  useEffect(() => {
    try {
      if (!localStorage.getItem(LS_KEY)) {
        const timer = window.setTimeout(() => setVisible(true), 400);
        return () => window.clearTimeout(timer);
      }
    } catch { /* noop */ }
  }, []);

  useEffect(() => {
    const header = document.querySelector("header");
    if (!header) return;
    const update = () => setTopOffset(header.getBoundingClientRect().height);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(header);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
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
          initial={{ y: -8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -8, opacity: 0 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
          style={{ top: topOffset }}
          className="sticky z-40 mx-auto w-full max-w-[1920px] px-4 pt-3 sm:px-6 lg:px-10 xl:px-12"
        >
          <div
            role="dialog"
            aria-label="Hinweis zu Hintergrund und Farben"
            className="w-full rounded-2xl border border-brand/30 bg-card p-4 shadow-xl shadow-brand/10 sm:p-5"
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

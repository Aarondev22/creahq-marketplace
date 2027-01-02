import { motion } from "motion/react";
import { ArrowRight, Sparkles, Store } from "lucide-react";
import { HeroNewsSlider } from "@/components/landing/HeroNewsSlider";
import { useI18n } from "@/lib/i18n";


export function Hero() {
  const { t } = useI18n();

  return (
    <section className="relative overflow-hidden">


      <motion.div
        aria-hidden
        className="pointer-events-none absolute -left-32 top-10 h-80 w-80 bg-brand/25 [animation:blob_18s_ease-in-out_infinite]"
        animate={{ rotate: 360 }}
        transition={{ duration: 60, repeat: Infinity, ease: "linear" }}
      />
      <motion.div
        aria-hidden
        className="pointer-events-none absolute right-0 top-32 h-72 w-72 bg-brand/15 [animation:blob_22s_ease-in-out_infinite]"
        animate={{ rotate: -360 }}
        transition={{ duration: 80, repeat: Infinity, ease: "linear" }}
      />

      <div className="relative mx-auto grid w-full max-w-[1920px] gap-8 px-4 pb-12 pt-8 sm:gap-10 sm:px-6 sm:pb-20 sm:pt-14 md:grid-cols-[1.15fr_1fr] md:pt-20 lg:px-10 xl:px-12">
        <div className="flex flex-col justify-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="inline-flex w-fit items-center gap-2 rounded-full border border-brand/30 bg-brand-soft px-4 py-1.5 text-sm font-semibold text-brand-ink"
          >
            <Sparkles className="h-3.5 w-3.5 text-brand" />
            {t("Marktplatz für kreative Services")}
          </motion.div>

          <h1 className="mt-5 font-display text-3xl font-black leading-tight tracking-tight text-brand-ink sm:text-5xl sm:leading-[0.95] md:text-6xl xl:text-7xl">
            {t("Mach")}{" "}
            <span className="relative inline-block">
              <span className="relative z-10 text-brand">{t("deins.")}</span>
              <motion.span
                aria-hidden
                className="absolute inset-x-0 bottom-1 -z-0 h-4 rounded-full bg-brand/20"
                initial={{ scaleX: 0, originX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ delay: 0.5, duration: 0.6, ease: "easeOut" }}
              />
            </span>
            <br />
            {t("Find")}{" "}
            <span className="italic text-brand-ink/80">{t("ihres.")}</span>
          </h1>

          <p className="mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground sm:mt-7 sm:text-xl lg:text-2xl">
            {t("CreaHQ ist der Marktplatz für kreative Services von echten Anbietern: Website Building, Design, Video & Audio, Gaming, Automationen und 3D-Druck — mit Paketen, Briefing, Lieferung und 10 Tagen Treuhand.")}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3 sm:mt-8">
            <button
              onClick={() => document.getElementById("entdecken")?.scrollIntoView({ behavior: "smooth" })}
              className="group inline-flex items-center gap-2 rounded-full bg-brand px-7 py-4 text-base font-bold text-primary-foreground brand-glow transition-transform hover:scale-105"
            >
              {t("Jetzt entdecken")}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </button>
            <a
              href="#verkaufen"
              className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-6 py-4 text-base font-semibold text-brand-ink transition-colors hover:border-brand hover:text-brand"
            >
              <Store className="h-4 w-4" />
              {t("Eigenen Shop eröffnen")}
            </a>
          </div>

          <div className="mt-6 text-sm text-muted-foreground sm:mt-8 sm:text-base">
            <span>{t("Werkstatt geöffnet — Anbieter willkommen.")}</span>
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.1 }}
          className="relative"
        >
          <HeroNewsSlider />
        </motion.div>
      </div>
    </section>
  );
}

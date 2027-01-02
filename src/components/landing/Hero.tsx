import { useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Search, Store } from "lucide-react";
import { HeroNewsSlider } from "@/components/landing/HeroNewsSlider";
import { PRODUCT_CATEGORIES } from "@/lib/categories";
import { useI18n } from "@/lib/i18n";

const HERO_CATEGORIES = PRODUCT_CATEGORIES.slice(0, 6);

export function Hero() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    navigate({ to: "/browse", search: { q, kind: "", cat: "", min: "", max: "", sort: "new" } as never });
  }

  return (
    <section className="relative overflow-hidden border-b border-border/60 bg-gradient-to-b from-surface to-background">
      <div className="relative mx-auto grid w-full max-w-[1920px] gap-8 px-4 pb-12 pt-8 sm:gap-10 sm:px-6 sm:pb-16 sm:pt-14 md:grid-cols-[1.15fr_1fr] md:pt-16 lg:px-10 xl:px-12">
        <div className="flex flex-col justify-center">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="inline-flex w-fit items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-sm font-semibold text-brand-ink"
          >
            <span className="h-2 w-2 rounded-full bg-brand" aria-hidden="true" />
            {t("Marktplatz für kreative Services")}
          </motion.div>

          <h1 className="mt-5 font-display text-3xl font-black leading-tight tracking-tight text-brand-ink sm:text-5xl sm:leading-[0.95] md:text-6xl xl:text-7xl">
            {t("Mach")}{" "}
            <span className="text-brand">{t("deins.")}</span>
            <br />
            {t("Find")}{" "}
            <span className="italic text-brand-ink/80">{t("ihres.")}</span>
          </h1>

          <p className="mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground sm:mt-7 sm:text-xl">
            {t("CreaHQ ist der Marktplatz für kreative Services von echten Anbietern: Website Building, Design, Video & Audio, Gaming, Automationen und 3D-Druck — mit Paketen, Briefing, Lieferung und 10 Tagen Treuhand.")}
          </p>

          <form onSubmit={submitSearch} className="mt-6 flex w-full max-w-xl flex-col gap-2 sm:flex-row sm:items-center">
            <label htmlFor="hero-search" className="sr-only">
              {t("Welchen Service suchst du?")}
            </label>
            <div className="flex min-h-12 flex-1 items-center gap-2 rounded-full border border-border bg-card px-4 shadow-sm focus-within:border-brand">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                id="hero-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("Welchen Service suchst du?")}
                className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-brand-ink placeholder:text-muted-foreground focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-brand px-6 text-base font-bold text-primary-foreground transition-transform hover:scale-[1.02]"
            >
              {t("Suchen")}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          <div className="mt-4 flex flex-wrap gap-2">
            {HERO_CATEGORIES.map((category) => (
              <Link
                key={category.slug}
                to="/browse"
                search={{ q: "", kind: "", cat: category.label, min: "", max: "", sort: "new" } as never}
                className="inline-flex min-h-10 items-center rounded-full border border-border bg-card px-4 text-sm font-semibold text-brand-ink transition-colors hover:border-brand hover:text-brand"
              >
                {t(category.label)}
              </Link>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => document.getElementById("entdecken")?.scrollIntoView({ behavior: "smooth" })}
              className="group inline-flex items-center gap-2 rounded-full border border-border bg-card px-5 py-3 text-sm font-semibold text-brand-ink transition-colors hover:border-brand hover:text-brand"
            >
              {t("Jetzt entdecken")}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </button>
            <a
              href="#verkaufen"
              className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-5 py-3 text-sm font-semibold text-brand-ink transition-colors hover:border-brand hover:text-brand"
            >
              <Store className="h-4 w-4" aria-hidden="true" />
              {t("Eigenen Shop eröffnen")}
            </a>
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="relative"
        >
          <HeroNewsSlider />
        </motion.div>
      </div>
    </section>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { fetchHeroSlides } from "@/lib/platform-settings.functions";
import { DEFAULT_HERO_SLIDES, isLightSlideColor, slideBackground, slideTextColor, type HeroSlide } from "@/lib/hero-slides";
import { useI18n } from "@/lib/i18n";
import { HeroSlideDialog } from "@/components/landing/HeroSlideDialog";

const AUTO_ROTATE_MS = 6000;
const SWIPE_THRESHOLD_PX = 40;

export function HeroNewsSlider() {
  const { t } = useI18n();
  const reduceMotion = useReducedMotion();
  const { data } = useQuery({
    queryKey: ["hero-slides"],
    queryFn: () => fetchHeroSlides(),
    placeholderData: DEFAULT_HERO_SLIDES,
    staleTime: 5 * 60 * 1000,
  });
  const slides: HeroSlide[] = data && data.length > 0 ? data : DEFAULT_HERO_SLIDES;
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [paused, setPaused] = useState(false);
  const [detailSlide, setDetailSlide] = useState<HeroSlide | null>(null);
  const touchStartX = useRef<number | null>(null);
  const current = slides[Math.min(index, slides.length - 1)];

  const go = useCallback(
    (next: number, dir: number) => {
      setDirection(dir);
      setIndex(((next % slides.length) + slides.length) % slides.length);
    },
    [slides.length],
  );

  useEffect(() => {
    if (index >= slides.length) setIndex(0);
  }, [index, slides.length]);

  useEffect(() => {
    if (paused || detailSlide || reduceMotion || slides.length < 2) return;
    const timer = setTimeout(() => go(index + 1, 1), AUTO_ROTATE_MS);
    return () => clearTimeout(timer);
  }, [index, paused, detailSlide, reduceMotion, slides.length, go]);

  function onTouchEnd(clientX: number) {
    const start = touchStartX.current;
    touchStartX.current = null;
    setPaused(false);
    if (start === null) return;
    const dx = clientX - start;
    if (Math.abs(dx) < SWIPE_THRESHOLD_PX) return;
    if (dx < 0) go(index + 1, 1);
    else go(index - 1, -1);
  }

  const external = /^https:\/\//.test(current.href);
  const hasVideo = current.type === "video" && Boolean(current.videoUrl);
  const hasMedia = hasVideo || Boolean(current.imageUrl);
  const textColor = slideTextColor(current);
  const lightText = isLightSlideColor(textColor);

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t("Schaufenster & News")}
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(index + 1, 1);
        if (e.key === "ArrowLeft") go(index - 1, -1);
      }}
    >
      <div
        className="relative aspect-[4/5] w-full overflow-hidden rounded-[2rem] border border-border bg-brand-ink shadow-2xl brand-glow sm:aspect-[4/3] sm:rounded-[2.5rem]"
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0].clientX;
          setPaused(true);
        }}
        onTouchEnd={(e) => onTouchEnd(e.changedTouches[0].clientX)}
      >
        <AnimatePresence initial={false} custom={direction} mode="popLayout">
          <motion.div
            key={current.id}
            custom={direction}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: direction * 60 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: direction * -60 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 cursor-zoom-in"
            role="group"
            aria-roledescription="slide"
            aria-label={`${index + 1} / ${slides.length}`}
            onClick={() => setDetailSlide(current)}
          >
            {hasVideo ? (
              <video
                src={current.videoUrl}
                poster={current.imageUrl || undefined}
                className="absolute inset-0 h-full w-full object-cover"
                autoPlay
                muted
                loop
                playsInline
              />
            ) : current.imageUrl ? (
              <img
                src={current.imageUrl}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
                loading={index === 0 ? "eager" : "lazy"}
              />
            ) : (
              <div aria-hidden className="absolute inset-0" style={{ background: slideBackground(current) }} />
            )}
            {(hasMedia || !current.bgColor) && (
              <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-slate-950/10" />
            )}

            <div className="relative flex h-full flex-col justify-between p-5 sm:p-8">
              <div className="flex flex-wrap items-center gap-2">
                {current.badge ? (
                  <span className="w-fit rounded-md bg-brand px-2.5 py-1 text-[11px] font-black uppercase tracking-widest text-primary-foreground">
                    {current.badge}
                  </span>
                ) : null}
                {current.patchVersion && (
                  <span className="w-fit rounded-md bg-slate-950/55 px-2.5 py-1 text-[11px] font-bold text-slate-50 backdrop-blur">
                    Version {current.patchVersion}
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-4">
                <h2
                  style={{ color: textColor }}
                  className="text-balance font-display text-3xl font-black leading-none tracking-tight sm:text-4xl lg:text-5xl"
                >
                  {current.title}
                </h2>
                {current.teaser && (
                  <p
                    style={{ color: textColor, opacity: 0.88 }}
                    className="max-w-md text-pretty text-sm leading-relaxed sm:text-base"
                  >
                    {current.teaser}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={current.href}
                    {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    onClick={(event) => event.stopPropagation()}
                    style={{ backgroundColor: lightText ? "#f8fafc" : "#0f172a", color: lightText ? "#0f172a" : "#f8fafc" }}
                    className="group inline-flex w-fit items-center gap-2 rounded-full px-5 py-3 text-sm font-bold transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {current.ctaLabel}
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </a>
                </div>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(index - 1, -1)}
              aria-label={t("Vorheriger Slide")}
              className="absolute left-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-slate-950/40 text-slate-50 backdrop-blur transition hover:bg-slate-950/70 sm:grid"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => go(index + 1, 1)}
              aria-label={t("Nächster Slide")}
              className="absolute right-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-slate-950/40 text-slate-50 backdrop-blur transition hover:bg-slate-950/70 sm:grid"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
      </div>

      {slides.length > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2" role="tablist" aria-label={t("Slides")}>
          {slides.map((slide, i) => (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`${t("Slide")} ${i + 1}: ${slide.title}`}
              onClick={() => go(i, i > index ? 1 : -1)}
              className="grid h-6 place-items-center"
            >
              <span
                className={`block h-2 rounded-full transition-all duration-300 ${
                  i === index ? "w-8 bg-brand" : "w-2 bg-muted-foreground/40 hover:bg-muted-foreground/70"
                }`}
              />
            </button>
          ))}
        </div>
      )}
      <HeroSlideDialog
        slide={detailSlide}
        open={Boolean(detailSlide)}
        onOpenChange={(open) => {
          if (!open) setDetailSlide(null);
        }}
      />
    </section>
  );
}

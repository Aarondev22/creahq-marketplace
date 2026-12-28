import type { CSSProperties, ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import {
  formatPatchDate,
  isLightSlideColor,
  slideBackground,
  slideTextColor,
  type HeroSlide,
} from "@/lib/hero-slides";

/** Einheitliche Darstellung eines Slides für Startseite und Schaufenster-Vorschau. */
export function slideCtaStyle(slide: HeroSlide): CSSProperties {
  const lightText = isLightSlideColor(slideTextColor(slide));
  return {
    backgroundColor: lightText ? "#f8fafc" : "#0f172a",
    color: lightText ? "#0f172a" : "#f8fafc",
  };
}

const PADDING = { hero: "p-5 sm:p-8", editor: "p-4 sm:p-6" } as const;
const TITLE = { hero: "text-3xl sm:text-4xl lg:text-5xl", editor: "text-xl sm:text-3xl" } as const;
const TEASER = { hero: "max-w-md text-sm sm:text-base", editor: "max-w-xl text-xs sm:text-sm" } as const;
const CHANGES = { hero: "max-w-md text-xs sm:text-sm", editor: "max-w-xl text-[11px] sm:text-xs" } as const;
const CTA = { hero: "px-5 py-3 text-sm", editor: "px-4 py-2 text-xs" } as const;

export function ShowcaseSlide({
  slide,
  density = "hero",
  loading = "lazy",
  cta,
}: {
  slide: HeroSlide;
  density?: "hero" | "editor";
  loading?: "eager" | "lazy";
  cta?: ReactNode;
}) {
  const hasVideo = slide.type === "video" && Boolean(slide.videoUrl);
  const hasImage = !hasVideo && Boolean(slide.imageUrl);
  const hasMedia = hasVideo || hasImage;
  const textColor = slideTextColor(slide);
  const layout = slide.layout ?? "bottom_left";
  const justify = layout === "center" ? "justify-center" : layout === "top_left" ? "justify-start" : "justify-end";
  const align = layout === "center" || layout === "bottom_center" ? "items-center text-center" : "items-start text-left";
  const date = formatPatchDate(slide.patchDate);
  const meta = [slide.patchVersion ? `Version ${slide.patchVersion}` : "", date].filter(Boolean).join(" · ");

  return (
    <div className="absolute inset-0 overflow-hidden">
      {hasVideo ? (
        <video
          key={slide.videoUrl}
          src={slide.videoUrl}
          poster={slide.imageUrl || undefined}
          className="absolute inset-0 h-full w-full object-cover"
          autoPlay
          muted
          loop
          playsInline
        />
      ) : hasImage ? (
        <img
          src={slide.imageUrl}
          alt=""
          width={1344}
          height={756}
          className="absolute inset-0 h-full w-full object-cover"
          loading={loading}
          fetchPriority={loading === "eager" ? "high" : "auto"}
          decoding="async"
        />
      ) : (
        <div aria-hidden className="absolute inset-0" style={{ background: slideBackground(slide) }} />
      )}
      {hasMedia && (
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/55 to-slate-950/5" />
      )}

      <div className={`relative flex h-full flex-col ${justify} ${PADDING[density]}`}>
        <div className={`flex flex-col gap-2.5 ${align} ${layout === "center" ? "my-auto" : ""}`}>
          {(slide.badge || meta) && (
            <div className={`flex flex-wrap items-center gap-2 ${align}`}>
              {slide.badge ? (
                <span className="w-fit rounded-md bg-brand px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-primary-foreground sm:text-[11px]">
                  {slide.badge}
                </span>
              ) : null}
              {meta ? (
                <span className="w-fit rounded-md bg-slate-950/55 px-2.5 py-1 text-[10px] font-bold text-slate-50 backdrop-blur sm:text-[11px]">
                  {meta}
                </span>
              ) : null}
            </div>
          )}

          <h2
            style={{ color: textColor }}
            className={`text-balance font-display font-black leading-none tracking-tight ${TITLE[density]}`}
          >
            {slide.title || (density === "editor" ? "Titel deines Slides …" : "Dein Titel")}
          </h2>

          {slide.teaser && (
            <p
              style={{ color: textColor, opacity: 0.88 }}
              className={`whitespace-pre-line text-pretty leading-relaxed ${TEASER[density]}`}
            >
              {slide.teaser}
            </p>
          )}

          {slide.type === "patch_note" && slide.patchChanges.length > 0 && (
            <ul style={{ color: textColor }} className={`flex flex-col gap-1 ${CHANGES[density]}`}>
              {slide.patchChanges.slice(0, density === "hero" ? 3 : 4).map((change, index) => (
                <li key={index} className="flex items-start gap-2 text-left">
                  <span
                    aria-hidden
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: textColor, opacity: 0.7 }}
                  />
                  <span className="leading-snug">{change}</span>
                </li>
              ))}
            </ul>
          )}

          <div className={`flex flex-wrap items-center gap-2.5 ${align === "items-center text-center" ? "justify-center" : ""}`}>
            {cta ?? (
              <span
                style={slideCtaStyle(slide)}
                className={`inline-flex w-fit items-center gap-2 rounded-full font-bold ${CTA[density]}`}
              >
                {slide.ctaLabel || "Ansehen"}
                <ArrowRight className={density === "hero" ? "h-4 w-4" : "h-3.5 w-3.5"} />
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

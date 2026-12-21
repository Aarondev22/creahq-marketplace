import { ArrowRight, ExternalLink, Play } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatPatchDate, slideBackground, type HeroSlide } from "@/lib/hero-slides";

export function HeroSlideDialog({
  slide,
  open,
  onOpenChange,
  preview = false,
}: {
  slide: HeroSlide | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview?: boolean;
}) {
  if (!slide) return null;
  const external = /^https:\/\//.test(slide.href);
  const isVideo = slide.type === "video" && Boolean(slide.videoUrl);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-5xl gap-0 overflow-y-auto rounded-[1.75rem] border-border bg-card p-0 shadow-2xl sm:rounded-[2rem]">
        <DialogTitle className="sr-only">{slide.title}</DialogTitle>
        <DialogDescription className="sr-only">
          {slide.badge ? `${slide.badge}: ${slide.teaser}` : slide.teaser || slide.title}
        </DialogDescription>

        <div className="relative aspect-[16/10] w-full overflow-hidden bg-brand-ink sm:aspect-[16/9]">
          {isVideo ? (
            <video
              key={slide.videoUrl}
              src={slide.videoUrl}
              poster={slide.imageUrl || undefined}
              className="absolute inset-0 h-full w-full object-cover"
              autoPlay
              muted
              loop
              playsInline
              controls
            />
          ) : slide.imageUrl ? (
            <img src={slide.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <div aria-hidden className="absolute inset-0" style={{ background: slideBackground(slide) }} />
          )}
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/10 to-transparent" />
          <div className="absolute bottom-4 left-4 flex flex-wrap items-center gap-2 sm:bottom-6 sm:left-6">
            {slide.badge && (
              <span className="rounded-md bg-brand px-2.5 py-1 text-[11px] font-black uppercase tracking-widest text-primary-foreground sm:text-xs">
                {slide.badge}
              </span>
            )}
            {isVideo && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/60 px-2.5 py-1 text-[11px] font-bold text-slate-50 backdrop-blur">
                <Play className="h-3 w-3" /> Video
              </span>
            )}
            {slide.patchVersion && (
              <span className="inline-flex items-center rounded-full bg-slate-950/60 px-2.5 py-1 text-[11px] font-bold text-slate-50 backdrop-blur">
                Version {slide.patchVersion}
              </span>
            )}
            {slide.patchDate && (
              <span className="inline-flex items-center rounded-full bg-slate-950/60 px-2.5 py-1 text-[11px] font-bold text-slate-50 backdrop-blur">
                {formatPatchDate(slide.patchDate)}
              </span>
            )}
          </div>
        </div>

        <div className="grid gap-5 p-5 sm:p-8">
          <div>
            <h2 className="text-balance font-display text-2xl font-black leading-tight tracking-tight text-brand-ink sm:text-4xl">
              {slide.title}
            </h2>
            {slide.teaser && (
              <p className="mt-3 max-w-3xl whitespace-pre-line text-pretty text-sm leading-relaxed text-foreground/80 sm:text-base">
                {slide.teaser}
              </p>
            )}
            {slide.type === "patch_note" && slide.patchChanges.length > 0 && (
              <ul className="mt-4 flex max-w-3xl flex-col gap-1.5 text-sm text-foreground">
                {slide.patchChanges.map((change, index) => (
                  <li key={index} className="flex items-start gap-2">
                    <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                    <span>{change}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {preview ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-3 text-sm font-bold text-primary-foreground">
                {slide.ctaLabel || "Ansehen"} <ArrowRight className="h-4 w-4" />
              </span>
            ) : (
              <a
                href={slide.href}
                {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-3 text-sm font-bold text-primary-foreground transition-transform hover:scale-[1.02]"
              >
                {slide.ctaLabel || "Ansehen"}
                {external ? <ExternalLink className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
              </a>
            )}
            <span className="text-xs text-muted-foreground">
              {preview ? "Vorschau-Link wird auf der Startseite aktiv." : external ? "Öffnet eine externe Seite." : "Öffnet die verlinkte Seite auf CreaHQ."}
            </span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

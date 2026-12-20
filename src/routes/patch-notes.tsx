import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { fetchHeroSlides } from "@/lib/platform-settings.functions";
import { DEFAULT_HERO_SLIDES } from "@/lib/hero-slides";

export const Route = createFileRoute("/patch-notes")({
  head: () => ({
    meta: [
      { title: "Patch-Notes — CreaHQ" },
      { name: "description", content: "Alle Updates und Neuerungen auf CreaHQ im Überblick." },
      { property: "og:title", content: "Patch-Notes — CreaHQ" },
      { property: "og:description", content: "Alle Updates und Neuerungen auf CreaHQ im Überblick." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PatchNotesPage,
});

function PatchNotesPage() {
  const { data } = useQuery({
    queryKey: ["hero-slides"],
    queryFn: () => fetchHeroSlides(),
    placeholderData: DEFAULT_HERO_SLIDES,
    staleTime: 5 * 60 * 1000,
  });
  const slides = (data && data.length > 0 ? data : DEFAULT_HERO_SLIDES).filter(
    (slide) => slide.type === "patch_note",
  );

  return (
    <PageShell eyebrow="Updates" title="Patch-Notes" lead="Was gerade neu ist auf CreaHQ.">
      {slides.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
          Noch keine Patch-Notes veröffentlicht.
        </p>
      ) : (
        <div className="not-prose flex flex-col gap-5">
          {slides.map((slide) => {
            const external = /^https:\/\//.test(slide.href);
            const linkSelf = slide.href === "/patch-notes";
            return (
              <article key={slide.id} id={slide.id} className="scroll-mt-24 overflow-hidden rounded-3xl border border-border bg-card">
                {slide.imageUrl && (
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-brand-ink">
                    <img src={slide.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
                  </div>
                )}
                <div className="flex flex-col gap-2.5 p-5 sm:p-6">
                  {slide.badge && (
                    <span className="w-fit rounded-md bg-brand px-2.5 py-1 text-[11px] font-black uppercase tracking-widest text-primary-foreground">
                      {slide.badge}
                    </span>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    {slide.patchVersion && <span className="rounded-md bg-brand-soft px-2 py-1 text-brand">{slide.patchVersion}</span>}
                    {slide.patchDate && <time dateTime={slide.patchDate}>{new Date(`${slide.patchDate}T00:00:00`).toLocaleDateString("de-DE", { day: "2-digit", month: "long", year: "numeric" })}</time>}
                  </div>
                  <h2 className="font-display text-2xl font-black leading-tight text-brand-ink">{slide.title}</h2>
                  {slide.teaser && (
                    <p className="whitespace-pre-line text-sm leading-relaxed text-foreground/80">{slide.teaser}</p>
                  )}
                  {slide.patchChanges.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-foreground/80">
                      {slide.patchChanges.map((change, index) => <li key={index}>{change}</li>)}
                    </ul>
                  )}
                  {!linkSelf && (
                    <a
                      href={slide.href}
                      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      className="mt-1 inline-flex w-fit items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-xs font-bold text-primary-foreground"
                    >
                      {slide.ctaLabel || "Ansehen"}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </PageShell>
  );
}

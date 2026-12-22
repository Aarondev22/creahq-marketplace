import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Maximize2,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import {
  fetchAdminPlatformSettings,
  fetchShowcasePickers,
  saveHeroSlides,
  type ShowcasePickers,
} from "@/lib/platform-settings.functions";
import {
  DEFAULT_HERO_SLIDES,
  DEFAULT_SLIDE_TEMPLATE,
  HERO_SLIDE_LIMITS,
  HERO_SLIDE_TYPES,
  slideBackground,
  type HeroSlide,
} from "@/lib/hero-slides";
import { HeroSlideDialog } from "@/components/landing/HeroSlideDialog";
import { ShowcaseSlide } from "@/components/landing/ShowcaseSlide";
import { SlideWizardForm } from "@/components/admin/SlideWizardForm";

const EMPTY_SLIDE: HeroSlide = {
  id: "",
  type: "product",
  badge: "NEU",
  title: "",
  teaser: "",
  imageUrl: "",
  videoUrl: "",
  ctaLabel: "Ansehen",
  href: "/browse",
  active: true,
  template: DEFAULT_SLIDE_TEMPLATE,
  bgColor: "",
  textColor: "",
  layout: "bottom_left",
  patchVersion: "",
  patchDate: "",
  patchChanges: [],
};

export function ShowcaseTab() {
  const getSettings = useServerFn(fetchAdminPlatformSettings);
  const getPickers = useServerFn(fetchShowcasePickers);
  const save = useServerFn(saveHeroSlides);
  const queryClient = useQueryClient();
  const [slides, setSlides] = useState<HeroSlide[]>([]);
  const [savedSlides, setSavedSlides] = useState<HeroSlide[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [editing, setEditing] = useState<{ index: number | null; slide: HeroSlide } | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [fullscreenSlide, setFullscreenSlide] = useState<HeroSlide | null>(null);
  const [pickers, setPickers] = useState<ShowcasePickers | null>(null);
  const [pickersLoading, setPickersLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getSettings()
      .then((s) => {
        if (cancelled) return;
        setSlides(s.heroSlides);
        setSavedSlides(s.heroSlides);
        setMigrationMissing(s.migrationMissing);
      })
      .catch((e: Error) => toast.error(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [getSettings]);

  useEffect(() => {
    let cancelled = false;
    getPickers()
      .then((result) => {
        if (!cancelled) setPickers(result);
      })
      .catch((error: Error) => {
        console.warn("Showcase pickers unavailable.", error);
      })
      .finally(() => !cancelled && setPickersLoading(false));
    return () => {
      cancelled = true;
    };
  }, [getPickers]);

  // Übersicht zeigt nur aktive Slides. Beim Bearbeiten zeigt die Vorschau ausschließlich den Entwurf.
  const previewSlides = useMemo(() => {
    const active = slides.filter((slide) => slide.active && slide.title.trim().length > 0);
    return active.length > 0 ? active : DEFAULT_HERO_SLIDES;
  }, [slides]);

  useEffect(() => {
    if (previewIndex > previewSlides.length - 1) setPreviewIndex(Math.max(0, previewSlides.length - 1));
  }, [previewIndex, previewSlides.length]);

  function update(next: HeroSlide[]) {
    setSlides(next);
    setDirty(true);
  }

  function startCreate() {
    setPreviewIndex(0);
    setEditing({ index: null, slide: { ...EMPTY_SLIDE, ctaLabel: "Ansehen", bgColor: "", textColor: "" } });
  }

  function startEdit(index: number) {
    setPreviewIndex(0);
    setEditing({ index, slide: { ...slides[index]! } });
  }

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= slides.length) return;
    const next = [...slides];
    [next[index], next[target]] = [next[target]!, next[index]!];
    update(next);
    if (editing?.index === index) setEditing({ ...editing, index: target });
    else if (editing?.index === target) setEditing({ ...editing, index });
  }

  function discardChanges() {
    setSlides(savedSlides);
    setEditing(null);
    setDirty(false);
    setPreviewIndex(0);
  }

  function commitEdit() {
    if (!editing) return;
    const { index, slide } = editing;
    if (!slide.title.trim()) return toast.error("Bitte einen Titel eingeben.");
    if (!/^\/(?!\/)|^https:\/\//.test(slide.href.trim())) return toast.error("Ziel-Link muss mit / oder https:// beginnen.");
    if (slide.imageUrl && !/^\/(?!\/)|^https:\/\//.test(slide.imageUrl.trim()))
      return toast.error("Bild-URL muss mit / oder https:// beginnen.");
    if (slide.videoUrl && !/^\/(?!\/)|^https:\/\//.test(slide.videoUrl.trim()))
      return toast.error("Video-URL muss mit / oder https:// beginnen.");
    const withId = { ...slide, id: slide.id || `slide-${Date.now().toString(36)}` };
    if (withId.type === "patch_note") {
      if (!withId.href.trim().startsWith("/patch-notes")) withId.href = "/patch-notes";
      if (!withId.href.includes("#")) withId.href = `/patch-notes#${withId.id}`;
    }
    const nextSlides = index === null ? [...slides, withId] : slides.map((s, i) => (i === index ? withId : s));
    update(nextSlides);
    setEditing(null);
    const activeSlides = nextSlides.filter((s) => s.active && s.title.trim().length > 0);
    const nextPreviewIndex = activeSlides.findIndex((s) => s.id === withId.id);
    setPreviewIndex(nextPreviewIndex >= 0 ? nextPreviewIndex : 0);
  }

  function removeSlide(index: number) {
    update(slides.filter((_, j) => j !== index));
    if (editing?.index === index) {
      setEditing(null);
    } else if (editing?.index !== null && editing?.index !== undefined && editing.index > index) {
      setEditing({ ...editing, index: editing.index - 1 });
    }
  }

  async function persist() {
    if (editing) {
      toast.error("Bitte übernimm oder schließe zuerst den offenen Entwurf.");
      return;
    }
    setSaving(true);
    try {
      const saved = await save({ data: { slides } });
      setSlides(saved);
      setSavedSlides(saved);
      setDirty(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["hero-slides"] }),
        queryClient.invalidateQueries({ queryKey: ["patch-notes"] }),
      ]);
      toast.success(
        saved.some((s) => s.active)
          ? "Änderungen veröffentlicht."
          : "Gespeichert – Startseite zeigt die Standard-Slides.",
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="h-24 animate-pulse rounded-2xl bg-brand-soft/50" />;

  const shownIndex = Math.min(previewIndex, previewSlides.length - 1);
  const preview = previewSlides.length > 0 ? previewSlides[Math.max(0, shownIndex)] : null;
  const activeCount = slides.filter((s) => s.active).length;
  const hasOwnActive = slides.some((s) => s.active && s.title.trim().length > 0);
  const isDefaultPreview = !hasOwnActive && !editing;

  return (
    <div className="flex flex-col gap-3">
      {migrationMissing && (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-foreground">
          Die Datenbank-Migration für das Schaufenster fehlt noch. Bitte <code>20261215180000_platform_settings_hero_and_ai.sql</code> in Supabase ausführen.
        </p>
      )}

      <div className="rounded-2xl border border-border bg-surface/70 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-widest text-brand">Schaufenster-Studio</span>
              {dirty && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  Ungespeicherte Änderungen
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {slides.length === 0
                ? "Keine eigenen Slides – die Startseite zeigt die 3 Standard-Slides."
                : `${activeCount} von ${slides.length} Slides aktiv. Die Reihenfolge hier ist die Reihenfolge auf der Startseite.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {slides.length === 0 && (
              <button
                type="button"
                onClick={() => update(DEFAULT_HERO_SLIDES.map((s) => ({ ...s })))}
                className="inline-flex min-h-9 items-center gap-1 rounded-full border border-border px-3 text-xs font-bold text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Standard übernehmen
              </button>
            )}
            <button
              type="button"
              disabled={slides.length >= HERO_SLIDE_LIMITS.slides}
              onClick={startCreate}
              className="inline-flex min-h-9 items-center gap-1 rounded-full border border-brand/40 bg-card px-3 text-xs font-bold text-brand-ink hover:border-brand disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" /> Neuer Slide
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t border-border/70 pt-3">
          {dirty && (
            <button
              type="button"
              disabled={saving}
              onClick={discardChanges}
              className="inline-flex min-h-9 items-center gap-1 rounded-full border border-border px-3 text-xs font-bold text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Verwerfen
            </button>
          )}
          <button
            type="button"
            disabled={!dirty || saving || Boolean(editing)}
            title={editing ? "Bitte zuerst den Entwurf übernehmen oder schließen." : undefined}
            onClick={persist}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-bold text-primary-foreground disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? "Veröffentlicht …" : "Änderungen veröffentlichen"}
          </button>
        </div>
      </div>

      {editing && (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <aside className="w-full lg:sticky lg:top-6 lg:w-[380px] lg:self-start xl:w-[420px]">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
              <Eye className="h-3.5 w-3.5 text-brand" /> So könnte es aussehen
            </div>
            <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wider text-brand">Live-Vorschau · Entwurf</p>
            <div className="relative mt-2 aspect-[16/10] w-full overflow-hidden rounded-2xl border border-border bg-card shadow-lg">
              <ShowcaseSlide slide={editing.slide} density="editor" loading="eager" />
            </div>
            <button
              type="button"
              onClick={() => setFullscreenSlide(editing.slide)}
              className="mt-2 inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-bold text-brand-ink hover:border-brand"
            >
              <Maximize2 className="h-3.5 w-3.5" /> Groß ansehen
            </button>
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
              Jede Eingabe erscheint sofort. „Übernehmen“ setzt den Entwurf in die Übersicht.
            </p>
          </aside>
          <div className="min-w-0 flex-1">
            <SlideWizardForm
              value={editing.slide}
              onChange={(slide) => setEditing({ ...editing, slide })}
              onCancel={() => setEditing(null)}
              onSubmit={commitEdit}
              pickers={pickers}
              pickersLoading={pickersLoading}
            />
          </div>
        </div>
      )}

      {!editing && preview && (
        <div>
        <div className="overflow-hidden rounded-2xl border border-brand/25 bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="absolute inline-flex h-full w-full rounded-full bg-brand opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-brand" />
              </span>
              <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {isDefaultPreview ? "Live-Vorschau · Standard-Slides" : editing ? "Live-Vorschau · Entwurf" : "Live-Vorschau"}
              </span>
            </div>
            <div className="flex items-center gap-1">
              {previewSlides.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Vorheriger Vorschau-Slide"
                    onClick={() => setPreviewIndex((shownIndex - 1 + previewSlides.length) % previewSlides.length)}
                    className="grid h-7 w-7 place-items-center rounded-full border border-border bg-card text-muted-foreground hover:border-brand hover:text-brand"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Nächster Vorschau-Slide"
                    onClick={() => setPreviewIndex((shownIndex + 1) % previewSlides.length)}
                    className="grid h-7 w-7 place-items-center rounded-full border border-border bg-card text-muted-foreground hover:border-brand hover:text-brand"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setFullscreenSlide(preview)}
                className="inline-flex min-h-8 items-center gap-1 rounded-full border border-border bg-card px-2.5 text-[11px] font-bold text-brand-ink hover:border-brand"
              >
                <Maximize2 className="h-3.5 w-3.5" /> Groß ansehen
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFullscreenSlide(preview)}
            aria-label="Große Vorschau öffnen"
            title="Klicken für große Vorschau"
            className="group relative block w-full cursor-zoom-in text-left"
          >
            <ShowcaseSlide slide={preview} density="editor" loading="eager" />
            <span className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-slate-950/60 px-2.5 py-1 text-[10px] font-bold text-slate-50 opacity-0 backdrop-blur transition group-hover:opacity-100">
              <Maximize2 className="h-3 w-3" /> Große Vorschau
            </span>
          </button>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/80 px-3 py-2">
            <span className="text-[11px] text-muted-foreground">
              Slide {Math.max(0, shownIndex) + 1} von {previewSlides.length}
              {editing ? " · Änderungen erscheinen sofort" : ""}
            </span>
            {previewSlides.length > 1 && (
              <div className="flex items-center gap-1.5">
                {previewSlides.map((s, i) => (
                  <button
                    key={`${s.id}-${i}`}
                    type="button"
                    onClick={() => setPreviewIndex(i)}
                    aria-label={`Vorschau: ${s.title || "Slide"}`}
                    aria-pressed={i === shownIndex}
                    className={`h-2 rounded-full transition-all ${i === shownIndex ? "w-6 bg-brand" : "w-2 bg-muted-foreground/40 hover:bg-muted-foreground/70"}`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
        </div>
      )}

      {!editing && (
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Slides auf der Startseite</span>
          {slides.length > 0 && <span className="text-[10px] text-muted-foreground">{slides.length}/{HERO_SLIDE_LIMITS.slides}</span>}
        </div>
        {slides.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border bg-card p-4 text-center text-xs text-muted-foreground">
            Noch keine eigenen Slides. Mit „Neuer Slide“ anlegen – die Vorschau zeigt sofort das Ergebnis.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {slides.map((slide, i) => (
              <li
                key={slide.id}
                className={`flex items-center gap-2 rounded-2xl border border-border bg-card p-2 transition-colors ${
                  slide.active ? "" : "opacity-60"
                }`}
              >
                <span className="hidden w-5 shrink-0 text-center text-[10px] font-black text-muted-foreground sm:block">{i + 1}</span>
                <button
                  type="button"
                  onClick={() => setFullscreenSlide(slide)}
                  aria-label={`${slide.title || "Slide"} groß ansehen`}
                  title="Große Vorschau"
                  className="relative h-14 w-20 shrink-0 overflow-hidden rounded-xl bg-brand-soft"
                >
                  {slide.type === "video" && slide.videoUrl ? (
                    <>
                      {slide.imageUrl && <img src={slide.imageUrl} alt="" className="h-full w-full object-cover" />}
                      <span className="absolute inset-0 grid place-items-center bg-slate-950/40 text-slate-50"><Play className="h-4 w-4" /></span>
                    </>
                  ) : slide.imageUrl ? (
                    <img src={slide.imageUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span aria-hidden className="block h-full w-full" style={{ background: slideBackground(slide) }} />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-brand-ink">{slide.badge || "—"}</span>
                    <span className="text-[10px] text-muted-foreground">{HERO_SLIDE_TYPES.find((t) => t.value === slide.type)?.label}</span>
                    {slide.patchVersion && (
                      <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">{slide.patchVersion}</span>
                    )}
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${slide.active ? "bg-emerald-500/15 text-emerald-700" : "bg-muted text-muted-foreground"}`}>
                      {slide.active ? "Aktiv" : "Pausiert"}
                    </span>
                  </div>
                  <div className="truncate text-sm font-bold text-foreground">{slide.title}</div>
                  <div className="truncate text-[11px] text-muted-foreground">{slide.ctaLabel || "Ansehen"} · {slide.href}</div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5 sm:flex-row sm:items-center">
                  <div className="flex items-center">
                    <IconBtn label="Nach oben" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="h-4 w-4" /></IconBtn>
                    <IconBtn label="Nach unten" onClick={() => move(i, 1)} disabled={i === slides.length - 1}><ArrowDown className="h-4 w-4" /></IconBtn>
                  </div>
                  <div className="flex items-center">
                    <IconBtn label={slide.active ? "Deaktivieren" : "Aktivieren"} onClick={() => update(slides.map((s, j) => (j === i ? { ...s, active: !s.active } : s)))}>
                      {slide.active ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </IconBtn>
                    <IconBtn label="Bearbeiten" onClick={() => startEdit(i)}><Pencil className="h-4 w-4" /></IconBtn>
                    <IconBtn label="Löschen" onClick={() => removeSlide(i)}><Trash2 className="h-4 w-4 text-red-600" /></IconBtn>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      )}

      <HeroSlideDialog
        slide={fullscreenSlide}
        open={Boolean(fullscreenSlide)}
        onOpenChange={(open) => {
          if (!open) setFullscreenSlide(null);
        }}
        preview
      />
    </div>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-brand-soft hover:text-foreground disabled:opacity-30"
    >
      {children}
    </button>
  );
}

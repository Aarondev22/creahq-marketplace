import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowRight,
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
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  fetchAdminPlatformSettings,
  fetchShowcasePickers,
  saveHeroSlides,
  type ShowcasePickerProduct,
  type ShowcasePickerShop,
  type ShowcasePickers,
} from "@/lib/platform-settings.functions";
import {
  DEFAULT_HERO_SLIDES,
  DEFAULT_SLIDE_TEMPLATE,
  HERO_SLIDE_LIMITS,
  HERO_SLIDE_TEMPLATES,
  HERO_SLIDE_TYPES,
  PRODUCT_SLIDE_TYPES,
  SHOP_SLIDE_TYPES,
  isLightSlideColor,
  slideBackground,
  slideTemplateBackground,
  slideTextColor,
  type HeroSlide,
} from "@/lib/hero-slides";
import { HeroSlideDialog } from "@/components/landing/HeroSlideDialog";
import { supabase } from "@/integrations/supabase/client";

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
  patchVersion: "",
  patchDate: "",
  patchChanges: [],
};

const inputCls =
  "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-brand";

const BG_PRESETS = ["#0d1117", "#1c1608", "#0f2540", "#2b1a4d", "#111827", "#f6f1e7", "#f8fafc", "#e11d48"];
const TEXT_PRESETS = ["#f8fafc", "#0f172a", "#fde68a", "#99f6e4", "#fca5a5"];

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

/** Lädt ein Bild direkt in den Storage-Bucket „listing-covers“ hoch und gibt die öffentliche URL zurück. */
async function uploadShowcaseImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Bitte eine Bilddatei wählen.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("Das Bild darf höchstens 8 MB groß sein.");
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) throw new Error("Bitte melde dich erneut an.");
  const safeName = file.name.replace(/[^\w.-]/g, "_").slice(-60) || "bild.jpg";
  const path = `${auth.user.id}/showcase-${crypto.randomUUID()}-${safeName}`;
  const { error } = await supabase.storage.from("listing-covers").upload(path, file, { upsert: false });
  if (error) throw new Error("Bild konnte nicht hochgeladen werden. Bitte Bucket und Rechte prüfen.");
  return supabase.storage.from("listing-covers").getPublicUrl(path).data.publicUrl;
}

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

  // Beim Bearbeiten steht der Entwurf immer an erster Stelle der Live-Vorschau.
  const previewSlides = useMemo(() => {
    const active = slides.filter((slide) => slide.active && slide.title.trim().length > 0);
    if (editing) {
      const draft = editing.slide;
      if (!draft.title.trim()) return active.length > 0 ? active : DEFAULT_HERO_SLIDES;
      return [draft, ...active.filter((slide) => editing.index === null || slide.id !== draft.id)];
    }
    return active.length > 0 ? active : DEFAULT_HERO_SLIDES;
  }, [slides, editing]);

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

      {preview && (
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
            <SlidePreview slide={preview} />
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
      )}

      {editing && (
        <SlideForm
          value={editing.slide}
          onChange={(slide) => setEditing({ ...editing, slide })}
          onCancel={() => setEditing(null)}
          onSubmit={commitEdit}
          pickers={pickers}
          pickersLoading={pickersLoading}
        />
      )}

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
                className={`flex items-center gap-2 rounded-2xl border p-2 transition-colors ${
                  editing?.index === i ? "border-brand bg-brand-soft/30" : "border-border bg-card"
                } ${slide.active ? "" : "opacity-60"}`}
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

function SlidePreview({ slide }: { slide: HeroSlide }) {
  const hasVideo = slide.type === "video" && Boolean(slide.videoUrl);
  const hasImage = !hasVideo && Boolean(slide.imageUrl);
  const hasMedia = hasVideo || hasImage;
  const textColor = slideTextColor(slide);
  const lightText = isLightSlideColor(textColor);
  return (
    <div className="relative aspect-[16/9] w-full overflow-hidden bg-brand-ink">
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
        <img src={slide.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div aria-hidden className="absolute inset-0" style={{ background: slideBackground(slide) }} />
      )}
      {(hasMedia || !slide.bgColor) && (
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/55 to-slate-950/5" />
      )}
      <div className="relative flex h-full flex-col justify-between p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          {slide.badge ? (
            <span className="w-fit rounded-md bg-brand px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-primary-foreground sm:text-[11px]">
              {slide.badge}
            </span>
          ) : null}
          {slide.patchVersion ? (
            <span className="w-fit rounded-md bg-slate-950/55 px-2.5 py-1 text-[10px] font-bold text-slate-50 backdrop-blur sm:text-[11px]">
              Version {slide.patchVersion}
            </span>
          ) : null}
        </div>
        <div className="flex flex-col gap-2.5">
          <h3
            style={{ color: textColor }}
            className="text-balance font-display text-xl font-black leading-none tracking-tight sm:text-3xl"
          >
            {slide.title || "Dein Titel"}
          </h3>
          {slide.teaser && (
            <p
              style={{ color: textColor, opacity: 0.88 }}
              className="max-w-xl text-pretty text-xs leading-relaxed sm:text-sm"
            >
              {slide.teaser}
            </p>
          )}
          <span
            style={{ backgroundColor: lightText ? "#f8fafc" : "#0f172a", color: lightText ? "#0f172a" : "#f8fafc" }}
            className="inline-flex w-fit items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
          >
            {slide.ctaLabel || "Ansehen"}
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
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

function UploadButton({ onUploaded }: { onUploaded: (url: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        className="hidden"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          setUploading(true);
          try {
            const url = await uploadShowcaseImage(file);
            onUploaded(url);
            toast.success("Bild hochgeladen und übernommen.");
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Bild konnte nicht hochgeladen werden.");
          } finally {
            setUploading(false);
          }
        }}
      />
      <button
        type="button"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
        className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-brand/40 bg-card px-3 text-xs font-bold text-brand-ink hover:border-brand disabled:opacity-50"
      >
        <Upload className="h-4 w-4" /> {uploading ? "Bild wird hochgeladen …" : "Aus Galerie/Ordner wählen"}
      </button>
      <p className="text-[10px] text-muted-foreground">PNG, JPG, WebP oder GIF, höchstens 8 MB. Das Bild landet direkt im Speicher von CreaHQ.</p>
    </div>
  );
}

function SlideForm({
  value,
  onChange,
  onCancel,
  onSubmit,
  pickers,
  pickersLoading,
}: {
  value: HeroSlide;
  onChange: (s: HeroSlide) => void;
  onCancel: () => void;
  onSubmit: () => void;
  pickers: ShowcasePickers | null;
  pickersLoading: boolean;
}) {
  const set = <K extends keyof HeroSlide>(key: K, v: HeroSlide[K]) => onChange({ ...value, [key]: v });
  const isVideo = value.type === "video";
  const isPatchNote = value.type === "patch_note";
  const isProductType = PRODUCT_SLIDE_TYPES.includes(value.type);
  const isShopType = SHOP_SLIDE_TYPES.includes(value.type);
  const selectedProductId = /^\/listing\/([0-9a-f-]{36})/i.exec(value.href)?.[1] ?? "";
  const selectedShopHandle = /^\/shop\/([^/?#]+)/i.exec(value.href)?.[1]?.toLowerCase() ?? "";
  const selectedImageProductId =
    pickers?.products.find((product) => product.cover_url && product.cover_url === value.imageUrl)?.id ?? "";
  const [patchImageSource, setPatchImageSource] = useState<"creahq" | "upload" | "url">("creahq");
  const [mediaSource, setMediaSource] = useState<"creahq" | "upload" | "library" | "url">("creahq");
  const [mediaQuery, setMediaQuery] = useState("");

  const mediaItems = useMemo(() => {
    const needle = mediaQuery.trim().toLowerCase();
    const matches = (text: string | null | undefined) => !needle || (text ?? "").toLowerCase().includes(needle);
    const products = !isPatchNote
      ? (pickers?.products ?? [])
          .filter((p) => Boolean(p.cover_url) && (matches(p.title) || matches(p.seller_handle)))
          .map((p) => ({
            key: `product-${p.id}`,
            kind: "product" as const,
            id: p.id,
            image: p.cover_url as string,
            title: p.title,
            handle: p.seller_handle,
          }))
      : [];
    const shops = !isPatchNote
      ? (pickers?.shops ?? [])
          .filter((s) => Boolean(s.handle) && Boolean(s.image_url) && (matches(s.display_name) || matches(s.handle)))
          .map((s) => ({
            key: `shop-${s.id}`,
            kind: "shop" as const,
            id: s.handle as string,
            image: s.image_url as string,
            title: s.display_name || `@${s.handle}`,
            handle: s.handle,
          }))
      : [];
    return [...products, ...shops];
  }, [mediaQuery, pickers, isPatchNote]);

  function changeType(next: HeroSlide["type"]) {
    const patchNext = next === "patch_note";
    onChange({
      ...value,
      type: next,
      href: patchNext && (!value.href.trim() || value.href === "/browse") ? "/patch-notes" : value.href,
      ctaLabel: patchNext && (!value.ctaLabel.trim() || value.ctaLabel === "Ansehen") ? "Update lesen" : value.ctaLabel,
    });
  }

  function pickProduct(id: string) {
    const product = pickers?.products.find((item) => item.id === id);
    if (!product) return;
    onChange({
      ...value,
      title: product.title,
      teaser: value.teaser.trim() || (product.seller_handle ? `Von @${product.seller_handle}` : ""),
      imageUrl: product.cover_url ?? value.imageUrl,
      href: `/listing/${product.id}`,
      badge: value.badge.trim() || (value.type === "pro_product" ? "PRO" : value.type === "new" ? "NEU" : "PRODUKT"),
    });
  }

  function pickProductImage(id: string) {
    const product = pickers?.products.find((item) => item.id === id);
    if (!product?.cover_url) return;
    onChange({ ...value, imageUrl: product.cover_url });
  }

  function pickShop(handle: string) {
    const shop = pickers?.shops.find((item) => (item.handle ?? "").toLowerCase() === handle.toLowerCase());
    if (!shop || !shop.handle) return;
    onChange({
      ...value,
      title: shop.display_name || `@${shop.handle}`,
      teaser: value.teaser.trim() || "Entdecke den Shop und seine Produkte.",
      imageUrl: shop.image_url ?? value.imageUrl,
      href: `/shop/${shop.handle}`,
      badge: value.badge.trim() || "SHOP",
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-3 rounded-2xl border border-brand/40 bg-card p-3"
    >
      <div className="flex items-center justify-between">
        <div>
          <span className="text-sm font-bold text-foreground">{value.id ? "Slide bearbeiten" : "Neuer Slide"}</span>
          <p className="text-[11px] text-muted-foreground">Jede Auswahl erscheint oben sofort in der Live-Vorschau.</p>
        </div>
        <button type="button" onClick={onCancel} aria-label="Abbrechen" className="grid h-8 w-8 place-items-center rounded-full hover:bg-brand-soft">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="rounded-xl border border-border p-2.5">
        <span className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Slide-Typ</span>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
          {HERO_SLIDE_TYPES.map((t) => {
            const active = value.type === t.value;
            return (
              <button
                key={t.value}
                type="button"
                onClick={() => changeType(t.value)}
                aria-pressed={active}
                className={`min-h-9 rounded-xl border px-3 text-left text-xs font-bold transition ${
                  active
                    ? "border-brand bg-brand-soft text-brand-ink"
                    : "border-border bg-background text-muted-foreground hover:border-brand/40 hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <Field label="Badge">
          <input className={inputCls} value={value.badge} maxLength={HERO_SLIDE_LIMITS.badge} placeholder="UPDATE v1.2" onChange={(e) => set("badge", e.target.value)} />
        </Field>
        <Field label="Titel">
          <input className={inputCls} required value={value.title} maxLength={HERO_SLIDE_LIMITS.title} onChange={(e) => set("title", e.target.value)} />
        </Field>
      </div>
      <Field label={`Teaser (${value.teaser.length}/${HERO_SLIDE_LIMITS.teaser})`}>
        <textarea className={`${inputCls} min-h-16 resize-y`} value={value.teaser} maxLength={HERO_SLIDE_LIMITS.teaser} onChange={(e) => set("teaser", e.target.value)} />
      </Field>

      {isProductType && (
        <div className="rounded-xl border border-border p-2.5">
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Produkt wählen</span>
          <ProductTilePicker
            products={pickers?.products ?? []}
            selectedId={selectedProductId}
            loading={pickersLoading}
            onPick={pickProduct}
          />
        </div>
      )}

      {isShopType && (
        <div className="rounded-xl border border-border p-2.5">
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Shop wählen</span>
          <ShopTilePicker
            shops={pickers?.shops ?? []}
            selectedHandle={selectedShopHandle}
            loading={pickersLoading}
            onPick={pickShop}
          />
        </div>
      )}

      <div className="rounded-xl border border-border p-2.5">
        <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          Design-Vorlage · 8 Farbwelten
        </span>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {HERO_SLIDE_TEMPLATES.map((template) => {
            const active = value.template === template.key && !value.bgColor;
            return (
              <button
                key={template.key}
                type="button"
                onClick={() => onChange({ ...value, template: template.key, bgColor: "" })}
                aria-pressed={active}
                title={template.description}
                className={`flex flex-col gap-1 rounded-xl border p-1.5 text-left transition ${
                  active ? "border-brand ring-1 ring-brand" : "border-border hover:border-brand/40"
                }`}
              >
                <span
                  aria-hidden
                  className="block aspect-[16/9] w-full rounded-lg"
                  style={{ background: slideTemplateBackground(template.key) }}
                />
                <span className="text-[11px] font-bold leading-tight text-foreground">{template.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-border p-2.5">
        <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Farben</span>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Hintergrund</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => set("bgColor", "")}
                aria-pressed={!value.bgColor}
                className={`min-h-8 rounded-full border px-2.5 text-[10px] font-bold transition ${
                  !value.bgColor ? "border-brand bg-brand-soft text-brand-ink" : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                Vorlage
              </button>
              {BG_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => set("bgColor", hex)}
                  aria-label={`Hintergrundfarbe ${hex}`}
                  aria-pressed={value.bgColor === hex}
                  style={{ backgroundColor: hex }}
                  className={`h-8 w-8 rounded-full border-2 transition ${value.bgColor === hex ? "border-brand ring-2 ring-brand/30" : "border-border"}`}
                />
              ))}
              <input
                type="color"
                aria-label="Eigene Hintergrundfarbe"
                value={value.bgColor || "#0d1117"}
                onChange={(e) => set("bgColor", e.target.value)}
                className="h-8 w-10 cursor-pointer rounded-lg border border-border bg-transparent p-0.5"
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Textfarbe</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => set("textColor", "")}
                aria-pressed={!value.textColor}
                className={`min-h-8 rounded-full border px-2.5 text-[10px] font-bold transition ${
                  !value.textColor ? "border-brand bg-brand-soft text-brand-ink" : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                Automatisch
              </button>
              {TEXT_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => set("textColor", hex)}
                  aria-label={`Textfarbe ${hex}`}
                  aria-pressed={value.textColor === hex}
                  style={{ backgroundColor: hex }}
                  className={`h-8 w-8 rounded-full border-2 transition ${value.textColor === hex ? "border-brand ring-2 ring-brand/30" : "border-border"}`}
                />
              ))}
              <input
                type="color"
                aria-label="Eigene Textfarbe"
                value={value.textColor || slideTextColor(value)}
                onChange={(e) => set("textColor", e.target.value)}
                className="h-8 w-10 cursor-pointer rounded-lg border border-border bg-transparent p-0.5"
              />
            </div>
          </div>
        </div>
        <p className="mt-1.5 text-[10px] text-muted-foreground">
          Ohne eigene Hintergrundfarbe gilt die gewählte Design-Vorlage. „Automatisch“ wählt dunkle oder helle Schrift passend zum Hintergrund.
        </p>
      </div>

      {isPatchNote && (
        <div className="flex flex-col gap-2 rounded-xl border border-border p-2.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Patch-Note-Details</span>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Versionsname">
              <input className={inputCls} value={value.patchVersion} maxLength={HERO_SLIDE_LIMITS.patchVersion} placeholder="v0.9.4" onChange={(e) => set("patchVersion", e.target.value)} />
            </Field>
            <Field label="Veröffentlichungsdatum">
              <input type="date" className={inputCls} value={value.patchDate} onChange={(e) => set("patchDate", e.target.value)} />
            </Field>
          </div>
          <Field label="Änderungen (eine Zeile pro Punkt)">
            <textarea
              className={`${inputCls} min-h-24 resize-y`}
              value={value.patchChanges.join("\n")}
              onChange={(e) => set("patchChanges", e.target.value.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, HERO_SLIDE_LIMITS.patchChanges))}
              placeholder={"Neue Suche mit letzten Suchen\nSofort-Veröffentlichung für alle Produkte"}
            />
          </Field>
          <p className="text-[10px] text-muted-foreground">Version und Datum erscheinen zusätzlich zur Design-Vorschau oben direkt im Slide.</p>
        </div>
      )}

      {!isPatchNote && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-border p-2.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {isVideo ? "Vorschaubild / Video" : "Bild (Cover)"}
          </span>
          <div className="grid grid-cols-2 gap-1 rounded-2xl border border-border p-1 sm:grid-cols-4">
            {([
              ["creahq", "Aus CreaHQ wählen"],
              ["upload", "Aus Galerie/Ordner wählen"],
              ["library", "Medienbibliothek"],
              ["url", "Eigene URL"],
            ] as ["creahq" | "upload" | "library" | "url", string][]).map(([source, label]) => (
              <button
                key={source}
                type="button"
                onClick={() => setMediaSource(source)}
                aria-pressed={mediaSource === source}
                className={`min-h-9 rounded-full px-3 text-xs font-bold transition ${
                  mediaSource === source
                    ? "bg-brand text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {mediaSource === "creahq" ? (
            <div className="flex flex-col gap-1.5">
              <div className="relative">
                <Search
                  aria-hidden
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  value={mediaQuery}
                  onChange={(e) => setMediaQuery(e.target.value)}
                  placeholder="Nach Produkt- oder Shop-Namen suchen ..."
                  aria-label="Nach Produkt- oder Shop-Namen suchen"
                  className={`${inputCls} pl-9`}
                />
              </div>
              {pickersLoading ? (
                <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">Medien laden …</p>
              ) : mediaItems.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                  Kein Produkt und kein Shop gefunden.
                </p>
              ) : (
                <ul className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto rounded-xl border border-border p-1.5 sm:grid-cols-3">
                  {mediaItems.slice(0, 60).map((item) => {
                    const isSelected =
                      item.kind === "product"
                        ? selectedProductId === item.id || selectedImageProductId === item.id
                        : selectedShopHandle === item.id.toLowerCase();
                    const pick = () => {
                      if (item.kind === "product") pickProduct(item.id);
                      else pickShop(item.id);
                    };
                    return (
                      <li key={item.key}>
                        <button
                          type="button"
                          onClick={pick}
                          aria-pressed={isSelected}
                          className={`flex w-full flex-col gap-1 rounded-xl p-1.5 text-left transition ${
                            isSelected ? "bg-brand-soft ring-1 ring-brand" : "hover:bg-brand-soft/50"
                          }`}
                        >
                          <span className="relative block aspect-[4/3] w-full overflow-hidden rounded-lg bg-brand-soft">
                            <img src={item.image} alt="" className="h-full w-full object-cover" />
                            <span className="absolute left-1 top-1 rounded bg-slate-950/65 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-50">
                              {item.kind === "product" ? "Produkt" : "Shop"}
                            </span>
                          </span>
                          <span className="block truncate text-xs font-bold text-foreground">{item.title}</span>
                          {item.handle && (
                            <span className="block truncate text-[10px] text-muted-foreground">@{item.handle}</span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="text-[10px] text-muted-foreground">
                Ein Klick übernimmt Bild, Titel, Teaser und Ziellink automatisch.
              </p>
            </div>
          ) : mediaSource === "upload" ? (
            <div className="flex flex-col gap-2">
              <UploadButton onUploaded={(url) => set("imageUrl", url)} />
              {value.imageUrl ? (
                <div className="relative aspect-[4/3] w-full max-w-xs overflow-hidden rounded-xl border border-border bg-brand-soft">
                  <img src={value.imageUrl} alt="" className="h-full w-full object-cover" />
                </div>
              ) : (
                <p className="text-[10px] text-muted-foreground">Noch kein Bild gewählt.</p>
              )}
            </div>
          ) : mediaSource === "library" ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-[10px] text-muted-foreground">Bereits verwendete Schaufensterbilder. Ein Klick übernimmt die Bild-URL.</p>
              <ul className="grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto rounded-xl border border-border p-1.5 sm:grid-cols-3">
                {[...new Set([
                  ...DEFAULT_HERO_SLIDES.map((slide) => slide.imageUrl),
                  ...(pickers?.products ?? []).map((product) => product.cover_url ?? ""),
                ].filter(Boolean))].slice(0, 60).map((image) => (
                  <li key={image}>
                    <button
                      type="button"
                      onClick={() => set("imageUrl", image)}
                      className={`block w-full overflow-hidden rounded-lg border ${value.imageUrl === image ? "border-brand ring-1 ring-brand" : "border-border"}`}
                    >
                      <img src={image} alt="" className="aspect-[4/3] w-full object-cover" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Field label={isVideo ? "Vorschaubild (Poster, optional)" : "Bild-URL (https://)"}>
                <input
                  className={inputCls}
                  value={value.imageUrl}
                  placeholder="https://…/bild.jpg"
                  onChange={(e) => set("imageUrl", e.target.value)}
                />
              </Field>
              {isVideo && (
                <Field label="Video-URL (mp4 / webm)">
                  <input
                    className={inputCls}
                    value={value.videoUrl}
                    placeholder="https://…/video.mp4 oder .webm"
                    onChange={(e) => set("videoUrl", e.target.value)}
                  />
                </Field>
              )}
              {value.imageUrl || (isVideo && value.videoUrl) ? (
                <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-border bg-brand-soft">
                  {isVideo && value.videoUrl ? (
                    <video
                      key={value.videoUrl}
                      src={value.videoUrl}
                      poster={value.imageUrl || undefined}
                      className="h-full w-full object-cover"
                      autoPlay
                      muted
                      loop
                      playsInline
                    />
                  ) : (
                    <img src={value.imageUrl} alt="" className="h-full w-full object-cover" />
                  )}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                  Live-Vorschau erscheint hier, sobald eine URL eingetragen ist.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {isPatchNote ? (
        <div className="flex flex-col gap-1.5 rounded-xl border border-border p-2.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Bild für die Patch-Note
          </span>
          <div className="grid grid-cols-3 gap-1 rounded-2xl border border-border p-1">
            {([
              ["creahq", "Bild von CreaHQ"],
              ["upload", "Galerie/Ordner"],
              ["url", "https-Link"],
            ] as ["creahq" | "upload" | "url", string][]).map(([valueKey, label]) => (
              <button
                key={valueKey}
                type="button"
                onClick={() => setPatchImageSource(valueKey)}
                aria-pressed={patchImageSource === valueKey}
                className={`min-h-9 rounded-full px-3 text-xs font-bold transition ${
                  patchImageSource === valueKey
                    ? "bg-brand text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {patchImageSource === "creahq" ? (
            pickersLoading ? (
              <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">Produkte laden …</p>
            ) : (
              <ProductTilePicker
                products={pickers?.products ?? []}
                selectedId={selectedImageProductId}
                loading={pickersLoading}
                onPick={pickProductImage}
                imageOnly
                emptyLabel="Kein Produkt mit Bild gefunden."
              />
            )
          ) : patchImageSource === "upload" ? (
            <UploadButton onUploaded={(url) => set("imageUrl", url)} />
          ) : (
            <input
              className={inputCls}
              value={value.imageUrl}
              placeholder="https://…/patch-note.jpg"
              onChange={(e) => set("imageUrl", e.target.value)}
            />
          )}
          {value.imageUrl && (
            <div className="relative aspect-[16/9] w-full max-w-sm overflow-hidden rounded-xl border border-border bg-brand-soft">
              <img src={value.imageUrl} alt="" className="h-full w-full object-cover" />
            </div>
          )}
        </div>
      ) : null}

      <div className="grid gap-2.5 sm:grid-cols-2">
        <Field label="Button-Text">
          <input className={inputCls} value={value.ctaLabel} maxLength={HERO_SLIDE_LIMITS.ctaLabel} onChange={(e) => set("ctaLabel", e.target.value)} />
        </Field>
        <Field label="Ziel-Link">
          <input className={inputCls} required value={value.href} placeholder="/browse?cat=graphics" onChange={(e) => set("href", e.target.value)} />
        </Field>
      </div>
      {isPatchNote && (
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Patch-Notes öffnen ihre eigene Seite <code>/patch-notes</code>. Der Link ist dafür schon eingetragen. Ein anderes Ziel kannst du jederzeit eintragen.
        </p>
      )}
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input type="checkbox" checked={value.active} onChange={(e) => set("active", e.target.checked)} className="h-4 w-4 accent-[var(--brand)]" />
        Aktiv auf Startseite
      </label>
      <button type="submit" className="min-h-10 rounded-full bg-brand text-sm font-bold text-primary-foreground">
        Übernehmen
      </button>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        „Übernehmen“ aktualisiert den Entwurf und die Vorschau. Erst „Änderungen veröffentlichen“ macht alle Slides auf der Startseite live.
      </p>
    </form>
  );
}

function ProductTilePicker({
  products,
  selectedId,
  onPick,
  loading,
  imageOnly = false,
  emptyLabel = "Kein Produkt gefunden.",
}: {
  products: ShowcasePickerProduct[];
  selectedId: string;
  onPick: (id: string) => void;
  loading?: boolean;
  imageOnly?: boolean;
  emptyLabel?: string;
}) {
  const [query, setQuery] = useState("");
  const available = useMemo(
    () => (imageOnly ? products.filter((product) => Boolean(product.cover_url)) : products),
    [products, imageOnly],
  );
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return available;
    return available.filter(
      (product) =>
        product.title.toLowerCase().includes(needle) ||
        (product.seller_handle ?? "").toLowerCase().includes(needle),
    );
  }, [available, query]);
  const shown = filtered.slice(0, 60);

  if (loading) {
    return <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">Produkte laden …</p>;
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Produkt suchen …"
          aria-label="Produkt suchen"
          className={`${inputCls} pl-9`}
        />
      </div>
      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">{emptyLabel}</p>
      ) : (
        <ul className="grid max-h-72 grid-cols-2 gap-1.5 overflow-y-auto rounded-xl border border-border p-1.5 sm:grid-cols-3">
          {shown.map((product) => {
            const isSelected = selectedId === product.id;
            return (
              <li key={product.id}>
                <button
                  type="button"
                  onClick={() => onPick(product.id)}
                  aria-pressed={isSelected}
                  className={`flex w-full flex-col gap-1 rounded-xl p-1.5 text-left transition ${
                    isSelected ? "bg-brand-soft ring-1 ring-brand" : "hover:bg-brand-soft/50"
                  }`}
                >
                  <span className="block aspect-[4/3] w-full overflow-hidden rounded-lg bg-brand-soft">
                    {product.cover_url ? (
                      <img src={product.cover_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="grid h-full w-full place-items-center text-[10px] text-muted-foreground">Kein Bild</span>
                    )}
                  </span>
                  <span className="line-clamp-2 text-xs font-bold leading-tight text-foreground">{product.title}</span>
                  <span className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                    <span className="font-bold text-brand">{euro.format((product.price_cents ?? 0) / 100)}</span>
                    {product.seller_handle && <span className="truncate">@{product.seller_handle}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {filtered.length > shown.length && (
        <p className="text-[10px] text-muted-foreground">
          Zeige {shown.length} von {filtered.length} Treffern – tippe mehr, um genauer zu suchen.
        </p>
      )}
    </div>
  );
}

function ShopTilePicker({
  shops,
  selectedHandle,
  onPick,
  loading,
}: {
  shops: ShowcasePickerShop[];
  selectedHandle: string;
  onPick: (handle: string) => void;
  loading?: boolean;
}) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const available = shops.filter((shop) => Boolean(shop.handle));
    if (!needle) return available;
    return available.filter(
      (shop) =>
        (shop.display_name ?? "").toLowerCase().includes(needle) ||
        (shop.handle ?? "").toLowerCase().includes(needle),
    );
  }, [shops, query]);
  const shown = filtered.slice(0, 60);

  if (loading) {
    return <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">Shops laden …</p>;
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Shop suchen …"
          aria-label="Shop suchen"
          className={`${inputCls} pl-9`}
        />
      </div>
      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">Kein Shop gefunden.</p>
      ) : (
        <ul className="grid max-h-72 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-border p-1.5 sm:grid-cols-2">
          {shown.map((shop) => {
            const handle = shop.handle ?? "";
            const isSelected = selectedHandle === handle.toLowerCase();
            const avatar = shop.avatar_url || shop.image_url;
            return (
              <li key={shop.id}>
                <button
                  type="button"
                  onClick={() => onPick(handle)}
                  aria-pressed={isSelected}
                  className={`flex w-full flex-col overflow-hidden rounded-xl border text-left transition ${
                    isSelected ? "border-brand ring-1 ring-brand" : "border-border hover:border-brand/40"
                  }`}
                >
                  <span className="relative block h-20 w-full overflow-hidden bg-brand-soft">
                    {shop.image_url ? (
                      <img src={shop.image_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span aria-hidden className="block h-full w-full bg-gradient-to-br from-brand-soft to-surface-warm" />
                    )}
                  </span>
                  <span className="flex items-center gap-2 p-2">
                    <span className="h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 border-card bg-brand-soft -mt-6 shadow-sm">
                      {avatar ? (
                        <img src={avatar} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span className="grid h-full w-full place-items-center text-[10px] font-black text-brand">
                          {(shop.display_name || handle).slice(0, 1).toUpperCase()}
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-foreground">{shop.display_name || `@${handle}`}</span>
                      <span className="block truncate text-[10px] text-muted-foreground">@{handle}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {filtered.length > shown.length && (
        <p className="text-[10px] text-muted-foreground">
          Zeige {shown.length} von {filtered.length} Treffern – tippe mehr, um genauer zu suchen.
        </p>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

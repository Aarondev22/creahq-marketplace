import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Eye, EyeOff, Maximize2, Pencil, Play, Plus, RotateCcw, Save, Trash2, X } from "lucide-react";
import {
  fetchAdminPlatformSettings,
  fetchShowcasePickers,
  saveHeroSlides,
  type ShowcasePickers,
} from "@/lib/platform-settings.functions";
import {
  DEFAULT_HERO_SLIDES,
  HERO_SLIDE_LIMITS,
  HERO_SLIDE_TYPES,
  PRODUCT_SLIDE_TYPES,
  SHOP_SLIDE_TYPES,
  type HeroSlide,
} from "@/lib/hero-slides";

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
};

const inputCls =
  "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-brand";

export function ShowcaseTab() {
  const getSettings = useServerFn(fetchAdminPlatformSettings);
  const getPickers = useServerFn(fetchShowcasePickers);
  const save = useServerFn(saveHeroSlides);
  const queryClient = useQueryClient();
  const [slides, setSlides] = useState<HeroSlide[]>([]);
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

  useEffect(() => {
    if (!fullscreenSlide) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setFullscreenSlide(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreenSlide]);

  const previewSlides = useMemo(() => {
    let base: HeroSlide[];
    if (editing) {
      base = editing.index === null
        ? [...slides, editing.slide]
        : slides.map((slide, index) => (index === editing.index ? editing.slide : slide));
    } else {
      base = slides;
    }
    const active = base.filter((slide) => slide.active && slide.title.trim().length > 0);
    if (active.length > 0) return active;
    // Während der Bearbeitung zeigen wir den Entwurf auch ohne "Aktiv"-Haken.
    if (editing && editing.slide.title.trim().length > 0) return [editing.slide];
    if (slides.length === 0) return DEFAULT_HERO_SLIDES;
    return active;
  }, [slides, editing]);

  useEffect(() => {
    if (previewIndex > previewSlides.length - 1) setPreviewIndex(Math.max(0, previewSlides.length - 1));
  }, [previewIndex, previewSlides.length]);

  function update(next: HeroSlide[]) {
    setSlides(next);
    setDirty(true);
  }

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= slides.length) return;
    const next = [...slides];
    [next[index], next[target]] = [next[target], next[index]];
    update(next);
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
    update(index === null ? [...slides, withId] : slides.map((s, i) => (i === index ? withId : s)));
    setEditing(null);
  }

  async function persist() {
    setSaving(true);
    try {
      const saved = await save({ data: { slides } });
      setSlides(saved);
      setDirty(false);
      await queryClient.invalidateQueries({ queryKey: ["hero-slides"] });
      toast.success(saved.some((s) => s.active) ? "Schaufenster gespeichert." : "Gespeichert – Startseite zeigt die Standard-Slides.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="h-24 animate-pulse rounded-2xl bg-brand-soft/50" />;

  const preview = previewSlides.length > 0
    ? previewSlides[Math.min(previewIndex, previewSlides.length - 1)]
    : null;
  const isDefaultPreview = slides.length === 0 && !editing && previewSlides === DEFAULT_HERO_SLIDES;

  return (
    <div className="flex flex-col gap-3">
      {migrationMissing && (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-foreground">
          Die Datenbank-Migration für das Schaufenster fehlt noch. Bitte <code>20261215180000_platform_settings_hero_and_ai.sql</code> in Supabase ausführen.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {slides.length === 0
            ? "Keine eigenen Slides – die Startseite zeigt die 3 Standard-Slides."
            : `${slides.filter((s) => s.active).length} von ${slides.length} Slides aktiv.`}
        </p>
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
            onClick={() => setEditing({ index: null, slide: { ...EMPTY_SLIDE } })}
            className="inline-flex min-h-9 items-center gap-1 rounded-full border border-border px-3 text-xs font-bold text-foreground hover:border-brand disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" /> Neuer Slide
          </button>
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={persist}
            className="inline-flex min-h-9 items-center gap-1 rounded-full bg-brand px-3 text-xs font-bold text-primary-foreground disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? "Speichert…" : "Speichern"}
          </button>
        </div>
      </div>

      {preview && (
        <div className="rounded-2xl border border-border bg-surface p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {isDefaultPreview
                ? "Live-Vorschau · Standard-Slides (so sieht es auf der Startseite aus)"
                : editing
                  ? "Live-Vorschau · inkl. aktuellem Entwurf (so sieht es auf der Startseite aus)"
                  : "Live-Vorschau (so sieht es auf der Startseite aus)"}
            </span>
            <div className="flex items-center gap-2">
              {previewSlides.length > 1 && (
                <div className="flex gap-1">
                  {previewSlides.map((s, i) => (
                    <button
                      key={`${s.id}-${i}`}
                      type="button"
                      onClick={() => setPreviewIndex(i)}
                      aria-label={`Vorschau: ${s.title || "Slide"}`}
                      className={`h-2 rounded-full transition-all ${i === Math.min(previewIndex, previewSlides.length - 1) ? "w-6 bg-brand" : "w-2 bg-muted-foreground/40 hover:bg-muted-foreground/70"}`}
                    />
                  ))}
                </div>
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
          <p className="mt-2 text-[11px] text-muted-foreground">Klicke auf die Vorschau, um sie groß im Vollbild anzusehen.</p>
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

      <ul className="flex flex-col gap-2">
        {slides.map((slide, i) => (
          <li key={slide.id} className={`flex items-center gap-1.5 rounded-2xl border border-border bg-card p-2 ${slide.active ? "" : "opacity-60"}`}>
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
                <span className="grid h-full w-full place-items-center text-[10px] text-muted-foreground">Kein Bild</span>
              )}
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-brand-ink">{slide.badge || "—"}</span>
                <span className="text-[10px] text-muted-foreground">{HERO_SLIDE_TYPES.find((t) => t.value === slide.type)?.label}</span>
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${slide.active ? "bg-emerald-500/15 text-emerald-700" : "bg-muted text-muted-foreground"}`}>
                  {slide.active ? "Aktiv" : "Pausiert"}
                </span>
              </div>
              <div className="truncate text-sm font-bold text-foreground">{slide.title}</div>
              <div className="truncate text-xs text-muted-foreground">{slide.href}</div>
            </div>
            <div className="flex shrink-0 flex-col items-center sm:flex-row">
              <div className="flex items-center">
                <IconBtn label="Nach oben" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="h-4 w-4" /></IconBtn>
                <IconBtn label="Nach unten" onClick={() => move(i, 1)} disabled={i === slides.length - 1}><ArrowDown className="h-4 w-4" /></IconBtn>
              </div>
              <div className="flex items-center">
                <IconBtn label={slide.active ? "Deaktivieren" : "Aktivieren"} onClick={() => update(slides.map((s, j) => (j === i ? { ...s, active: !s.active } : s)))}>
                  {slide.active ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </IconBtn>
                <IconBtn label="Bearbeiten" onClick={() => setEditing({ index: i, slide: { ...slide } })}><Pencil className="h-4 w-4" /></IconBtn>
                <IconBtn label="Löschen" onClick={() => update(slides.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></IconBtn>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {fullscreenSlide && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Große Slide-Vorschau"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setFullscreenSlide(null);
          }}
        >
          <div className="flex max-h-[96vh] w-full max-w-5xl flex-col gap-3 rounded-[2rem] border border-border bg-card p-3 shadow-2xl sm:p-4">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-foreground">{fullscreenSlide.title || "Slide-Vorschau"}</p>
                <p className="text-[11px] text-muted-foreground">
                  {HERO_SLIDE_TYPES.find((t) => t.value === fullscreenSlide.type)?.label} · So erscheint der Slide auf der Startseite
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFullscreenSlide(null)}
                aria-label="Große Vorschau schließen"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-card text-foreground hover:border-brand hover:text-brand"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 overflow-y-auto">
              <SlidePreview slide={fullscreenSlide} large />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SlidePreview({ slide, large = false }: { slide: HeroSlide; large?: boolean }) {
  return (
    <div
      className={`relative w-full overflow-hidden border border-border bg-brand-ink ${
        large ? "aspect-[16/9] rounded-[1.5rem]" : "aspect-[4/5] rounded-[1.5rem] sm:aspect-[4/3]"
      }`}
    >
      {slide.type === "video" && slide.videoUrl ? (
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
      ) : slide.imageUrl ? (
        <img src={slide.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-brand" />
      )}
      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-slate-950/10" />
      <div className={`relative flex h-full flex-col justify-between ${large ? "p-6 sm:p-10" : "p-4 sm:p-6"}`}>
        {slide.badge ? (
          <span className={`w-fit rounded-md bg-brand px-2.5 py-1 font-black uppercase tracking-widest text-primary-foreground ${large ? "text-xs sm:text-sm" : "text-[11px]"}`}>
            {slide.badge}
          </span>
        ) : (
          <span />
        )}
        <div className={`flex flex-col ${large ? "gap-4 sm:gap-5" : "gap-3"}`}>
          <h3 className={`text-balance font-display font-black leading-none tracking-tight text-slate-50 ${large ? "text-3xl sm:text-5xl" : "text-2xl sm:text-3xl"}`}>
            {slide.title || "Dein Titel"}
          </h3>
          {slide.teaser && (
            <p className={`max-w-xl text-pretty leading-relaxed text-slate-200 ${large ? "text-base sm:text-lg" : "text-sm"}`}>
              {slide.teaser}
            </p>
          )}
          <span className={`inline-flex w-fit items-center gap-2 rounded-full bg-slate-50 font-bold text-slate-950 ${large ? "px-5 py-3 text-base" : "px-4 py-2 text-sm"}`}>
            {slide.ctaLabel || "Ansehen"}
            <span aria-hidden>→</span>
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
  const showProductPicker = PRODUCT_SLIDE_TYPES.includes(value.type);
  const showShopPicker = SHOP_SLIDE_TYPES.includes(value.type);
  const selectedProductId = /^\/listing\/([0-9a-f-]{36})/i.exec(value.href)?.[1] ?? "";
  const selectedShopHandle = /^\/shop\/([^/?#]+)/i.exec(value.href)?.[1]?.toLowerCase() ?? "";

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
      className="flex flex-col gap-2.5 rounded-2xl border border-brand/40 bg-card p-3"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-foreground">{value.id ? "Slide bearbeiten" : "Neuer Slide"}</span>
        <button type="button" onClick={onCancel} aria-label="Abbrechen" className="grid h-8 w-8 place-items-center rounded-full hover:bg-brand-soft">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <Field label="Typ">
          <select className={inputCls} value={value.type} onChange={(e) => set("type", e.target.value as HeroSlide["type"])}>
            {HERO_SLIDE_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Badge">
          <input className={inputCls} value={value.badge} maxLength={HERO_SLIDE_LIMITS.badge} placeholder="UPDATE v1.2" onChange={(e) => set("badge", e.target.value)} />
        </Field>
      </div>

      {showProductPicker && (
        <Field label="Produkt auswählen (füllt Titel, Bild & Link automatisch)">
          <select
            className={inputCls}
            value={selectedProductId}
            disabled={pickersLoading}
            onChange={(e) => pickProduct(e.target.value)}
          >
            <option value="">{pickersLoading ? "Produkte laden …" : "Produkt wählen …"}</option>
            {(pickers?.products ?? []).map((product) => (
              <option key={product.id} value={product.id}>
                {product.title}{product.seller_handle ? ` · @${product.seller_handle}` : ""}
              </option>
            ))}
          </select>
        </Field>
      )}

      {showShopPicker && (
        <Field label="Shop auswählen (füllt Titel, Bild & Link automatisch)">
          <select
            className={inputCls}
            value={selectedShopHandle}
            disabled={pickersLoading}
            onChange={(e) => pickShop(e.target.value)}
          >
            <option value="">{pickersLoading ? "Shops laden …" : "Shop wählen …"}</option>
            {(pickers?.shops ?? []).filter((shop) => !!shop.handle).map((shop) => (
              <option key={shop.id} value={(shop.handle ?? "").toLowerCase()}>
                {shop.display_name || `@${shop.handle}`} · @{shop.handle}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Field label="Titel">
        <input className={inputCls} required value={value.title} maxLength={HERO_SLIDE_LIMITS.title} onChange={(e) => set("title", e.target.value)} />
      </Field>
      <Field label={`Teaser (${value.teaser.length}/${HERO_SLIDE_LIMITS.teaser})`}>
        <textarea className={`${inputCls} min-h-16 resize-y`} value={value.teaser} maxLength={HERO_SLIDE_LIMITS.teaser} onChange={(e) => set("teaser", e.target.value)} />
      </Field>
      <Field label={isVideo ? "Vorschaubild (Poster, optional)" : "Bild-URL (Cover)"}>
        <input className={inputCls} value={value.imageUrl} placeholder="https://… oder /hero/bild.png" onChange={(e) => set("imageUrl", e.target.value)} />
      </Field>
      {isVideo && (
        <Field label="Video-URL (mp4 / webm)">
          <input className={inputCls} value={value.videoUrl} placeholder="https://…/video.mp4 oder /hero/video.mp4" onChange={(e) => set("videoUrl", e.target.value)} />
        </Field>
      )}
      <div className="grid gap-2.5 sm:grid-cols-2">
        <Field label="Button-Text">
          <input className={inputCls} value={value.ctaLabel} maxLength={HERO_SLIDE_LIMITS.ctaLabel} onChange={(e) => set("ctaLabel", e.target.value)} />
        </Field>
        <Field label="Ziel-Link">
          <input className={inputCls} required value={value.href} placeholder="/browse?cat=graphics" onChange={(e) => set("href", e.target.value)} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input type="checkbox" checked={value.active} onChange={(e) => set("active", e.target.checked)} className="h-4 w-4 accent-[var(--brand)]" />
        Aktiv auf Startseite
      </label>
      <button type="submit" className="min-h-10 rounded-full bg-brand text-sm font-bold text-primary-foreground">
        Übernehmen
      </button>
      <p className="text-[11px] text-muted-foreground">Änderungen gehen erst mit „Speichern“ live – in der Vorschau oben (und im Vollbild) siehst du alles vorher.</p>
    </form>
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

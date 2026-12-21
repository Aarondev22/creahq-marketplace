import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, ChevronLeft, ChevronRight, Search, Upload, X } from "lucide-react";
import type {
  ShowcasePickerProduct,
  ShowcasePickerShop,
  ShowcasePickers,
} from "@/lib/platform-settings.functions";
import {
  HERO_SLIDE_LIMITS,
  HERO_SLIDE_TEMPLATES,
  HERO_SLIDE_TYPES,
  SLIDE_LAYOUTS,
  showcaseFlowFor,
  showcaseStepsFor,
  slideTemplateBackground,
  slideTextColor,
  type HeroSlide,
  type ShowcaseStepId,
} from "@/lib/hero-slides";
import { supabase } from "@/integrations/supabase/client";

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

export function SlideWizardForm({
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
  const flow = showcaseFlowFor(value.type);
  const isVideo = flow.video;
  const isPatchNote = flow.patch;
  const steps = showcaseStepsFor(value.type);
  const [stepId, setStepId] = useState<ShowcaseStepId>("category");
  const stepIndex = Math.max(
    0,
    steps.findIndex((entry) => entry.id === stepId),
  );
  const currentStep = steps[stepIndex]!.id;
  const [mediaSource, setMediaSource] = useState<"creahq" | "upload" | "url">("creahq");
  const [mediaQuery, setMediaQuery] = useState("");
  const selectedProductId = /^\/listing\/([0-9a-f-]{36})/i.exec(value.href)?.[1] ?? "";
  const selectedShopHandle = /^\/shop\/([^/?#]+)/i.exec(value.href)?.[1]?.toLowerCase() ?? "";
  const selectedImageProductId =
    pickers?.products.find((product) => product.cover_url && product.cover_url === value.imageUrl)?.id ?? "";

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
      badge: patchNext && !value.badge.trim() ? "PATCH-NOTES" : value.badge,
    });
  }

  function pickProduct(id: string) {
    const product = pickers?.products.find((item) => item.id === id);
    if (!product) return;
    const price = euro.format((product.price_cents ?? 0) / 100);
    const teaser = [price, product.seller_handle ? `von @${product.seller_handle}` : ""].filter(Boolean).join(" · ");
    const defaultBadge = value.type === "pro_product" ? "PRO" : value.type === "new" ? "NEU" : "PRODUKT";
    const hasDefaultBadge = !value.badge.trim() || ["PRODUKT", "PRO", "NEU", "SHOP"].includes(value.badge.trim());
    onChange({
      ...value,
      title: product.title,
      teaser,
      imageUrl: product.cover_url ?? value.imageUrl,
      href: `/listing/${product.id}`,
      badge: hasDefaultBadge ? defaultBadge : value.badge,
    });
  }

  function pickProductImage(id: string) {
    const product = pickers?.products.find((item) => item.id === id);
    if (!product?.cover_url) return;
    onChange({ ...value, imageUrl: product.cover_url });
  }

  function pickShopImage(handle: string) {
    const id = handle.toLowerCase();
    const shop = pickers?.shops.find((item) => (item.handle ?? "").toLowerCase() === id);
    if (!shop?.image_url) return;
    onChange({ ...value, imageUrl: shop.image_url });
  }

  function pickShop(handle: string) {
    const shop = pickers?.shops.find((item) => (item.handle ?? "").toLowerCase() === handle.toLowerCase());
    if (!shop || !shop.handle) return;
    onChange({
      ...value,
      title: shop.display_name || `@${shop.handle}`,
      teaser: "Entdecke den Shop und seine Produkte.",
      imageUrl: shop.image_url || shop.avatar_url || value.imageUrl,
      href: `/shop/${shop.handle}`,
      badge: value.badge.trim() || "SHOP",
    });
  }

  const goNext = () => setStepId(steps[Math.min(steps.length - 1, stepIndex + 1)]!.id);
  const goBack = () => setStepId(steps[Math.max(0, stepIndex - 1)]!.id);
  const isLastStep = stepIndex === steps.length - 1;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!isLastStep) {
          goNext();
          return;
        }
        onSubmit();
      }}
      className="flex flex-col gap-3 rounded-2xl border border-brand/40 bg-card p-3"
    >
      <div className="flex items-center justify-between">
        <div>
          <span className="text-sm font-bold text-foreground">{value.id ? "Slide bearbeiten" : "Neuer Slide"}</span>
          <p className="text-[11px] text-muted-foreground">
            Schritt {stepIndex + 1} von {steps.length} · Jede Änderung erscheint sofort in der Vorschau.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Abbrechen"
          className="grid h-8 w-8 place-items-center rounded-full hover:bg-brand-soft"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <ol className={`grid gap-1 ${steps.length === 4 ? "grid-cols-4" : "grid-cols-3"}`}>
        {steps.map((entry, index) => {
          const active = stepIndex === index;
          const done = stepIndex > index;
          return (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => setStepId(entry.id)}
                aria-current={active ? "step" : undefined}
                className={`flex w-full items-center gap-1.5 rounded-xl border px-2 py-1.5 text-left transition ${
                  active
                    ? "border-brand bg-brand-soft text-brand-ink"
                    : done
                      ? "border-brand/30 text-foreground"
                      : "border-border text-muted-foreground"
                }`}
              >
                <span
                  className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-black ${
                    active ? "bg-brand text-primary-foreground" : done ? "bg-brand-soft text-brand-ink" : "bg-muted"
                  }`}
                >
                  {done ? <Check className="h-3 w-3" /> : index + 1}
                </span>
                <span className="truncate text-[11px] font-bold">{entry.label}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {currentStep === "category" && (
        <Section title={`${stepIndex + 1} · Kategorie`}>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Was soll der Slide zeigen? Nur passende Optionen erscheinen in den nächsten Schritten.
          </p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {HERO_SLIDE_TYPES.map((t) => {
              const active = value.type === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => changeType(t.value)}
                  aria-pressed={active}
                  className={`flex flex-col gap-0.5 rounded-xl border p-2.5 text-left transition ${
                    active
                      ? "border-brand bg-brand-soft"
                      : "border-border bg-background hover:border-brand/40"
                  }`}
                >
                  <span className={`text-xs font-bold ${active ? "text-brand-ink" : "text-foreground"}`}>{t.label}</span>
                  <span className="text-[10px] leading-snug text-muted-foreground">{t.hint}</span>
                </button>
              );
            })}
          </div>
        </Section>
      )}

      {currentStep === "background" && (
        <Section title={`${stepIndex + 1} · Hintergrund`}>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Wähle einen Hintergrund. Ein Bild liegt später über dem Hintergrund.
          </p>
          <div className="grid grid-cols-4 gap-1.5">
                {HERO_SLIDE_TEMPLATES.map((template) => {
                  const active = value.template === template.key && !value.bgColor;
                  return (
                    <button
                      key={template.key}
                      type="button"
                      onClick={() => onChange({ ...value, template: template.key, bgColor: "" })}
                      aria-pressed={active}
                      title={template.description}
                      className={`flex flex-col gap-1 rounded-xl border p-1 text-left transition ${
                        active ? "border-brand ring-1 ring-brand" : "border-border hover:border-brand/40"
                      }`}
                    >
                      <span
                        aria-hidden
                        className="block aspect-[16/9] w-full rounded-lg"
                        style={{ background: slideTemplateBackground(template.key) }}
                      />
                      <span className="truncate text-[10px] font-bold leading-tight text-foreground">
                        {template.label}
                      </span>
                    </button>
                  );
                })}
              </div>
          <p className="text-[10px] text-muted-foreground">
            {HERO_SLIDE_TEMPLATES.length} Vorlagen. Helle Vorlagen bekommen automatisch dunkle Schrift.
          </p>
          <div className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Eigene Hintergrundfarbe
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => set("bgColor", "")}
                    aria-pressed={!value.bgColor}
                    className={`min-h-8 rounded-full border px-2.5 text-[10px] font-bold transition ${
                      !value.bgColor
                        ? "border-brand bg-brand-soft text-brand-ink"
                        : "border-border text-muted-foreground hover:text-foreground"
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
                      className={`h-8 w-8 rounded-full border-2 transition ${
                        value.bgColor === hex ? "border-brand ring-2 ring-brand/30" : "border-border"
                      }`}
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
        </Section>
      )}

      {currentStep === "layout" && (
        <Section title={`${stepIndex + 1} · Layout & Schrift`}>
          <div>
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Text-Position
            </span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {SLIDE_LAYOUTS.map((option) => {
                const active = (value.layout ?? "bottom_left") === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => set("layout", option.value)}
                    aria-pressed={active}
                    className={`flex min-h-9 items-center justify-center gap-1.5 rounded-xl border text-[11px] font-bold transition ${
                      active
                        ? "border-brand bg-brand-soft text-brand-ink"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <LayoutGlyph layout={option.value} />
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Schriftfarbe</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => set("textColor", "")}
                aria-pressed={!value.textColor}
                className={`min-h-8 rounded-full border px-2.5 text-[10px] font-bold transition ${
                  !value.textColor
                    ? "border-brand bg-brand-soft text-brand-ink"
                    : "border-border text-muted-foreground hover:text-foreground"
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
                  className={`h-8 w-8 rounded-full border-2 transition ${
                    value.textColor === hex ? "border-brand ring-2 ring-brand/30" : "border-border"
                  }`}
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
            <p className="text-[10px] text-muted-foreground">„Automatisch“ wählt eine gut lesbare Farbe.</p>
          </div>
        </Section>
      )}

      {currentStep === "content" && (
        <Section title={`${stepIndex + 1} · Was drauf kommt`}>
          {flow.product && (
            <div>
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Produkt wählen
              </span>
              <ProductTilePicker
                products={pickers?.products ?? []}
                selectedId={selectedProductId}
                loading={pickersLoading}
                onPick={pickProduct}
              />
            </div>
          )}

          {flow.shop && (
            <div>
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Shop wählen
              </span>
              <ShopTilePicker
                shops={pickers?.shops ?? []}
                selectedHandle={selectedShopHandle}
                loading={pickersLoading}
                onPick={pickShop}
              />
            </div>
          )}

          {flow.patch && (
            <div className="flex flex-col gap-2 rounded-xl bg-brand-soft/30 p-2.5">
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Version">
                  <input
                    className={inputCls}
                    value={value.patchVersion}
                    maxLength={HERO_SLIDE_LIMITS.patchVersion}
                    placeholder="v1.1.0"
                    onChange={(e) => set("patchVersion", e.target.value)}
                  />
                </Field>
                <Field label="Datum">
                  <input
                    type="date"
                    className={inputCls}
                    value={value.patchDate}
                    onChange={(e) => set("patchDate", e.target.value)}
                  />
                </Field>
              </div>
              <Field label="Änderungen (eine Zeile pro Punkt)">
                <textarea
                  className={`${inputCls} min-h-24 resize-y`}
                  value={value.patchChanges.join("\n")}
                  onChange={(e) =>
                    set(
                      "patchChanges",
                      e.target.value
                        .split("\n")
                        .map((line) => line.trim())
                        .filter(Boolean)
                        .slice(0, HERO_SLIDE_LIMITS.patchChanges),
                    )
                  }
                  placeholder={"Neue Suche mit letzten Suchen\nSofort-Veröffentlichung für alle Produkte"}
                />
              </Field>
              <p className="text-[10px] text-muted-foreground">
                Version, Datum und die ersten Punkte stehen direkt im Slide. Alle Punkte stehen in der großen Vorschau.
              </p>
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Badge">
              <input
                className={inputCls}
                value={value.badge}
                maxLength={HERO_SLIDE_LIMITS.badge}
                placeholder="UPDATE"
                onChange={(e) => set("badge", e.target.value)}
              />
            </Field>
            <Field label="Titel">
              <input
                className={inputCls}
                required
                value={value.title}
                maxLength={HERO_SLIDE_LIMITS.title}
                onChange={(e) => set("title", e.target.value)}
              />
            </Field>
          </div>
          <Field label={`Text (${value.teaser.length}/${HERO_SLIDE_LIMITS.teaser})`}>
            <textarea
              className={`${inputCls} min-h-16 resize-y`}
              value={value.teaser}
              maxLength={HERO_SLIDE_LIMITS.teaser}
              onChange={(e) => set("teaser", e.target.value)}
            />
          </Field>

          {!flow.image && (
            <p className="rounded-xl border border-border bg-background p-2.5 text-[11px] leading-relaxed text-muted-foreground">
              Bild und Link kommen aus dem gewählten {flow.shop ? "Shop" : "Produkt"}. Wähle oben zuerst eins aus.
            </p>
          )}

          {flow.image && (
          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {isVideo ? "Video & Vorschaubild" : "Bild"}
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-2xl border border-border p-1">
              {(
                [
                  ["creahq", "Aus CreaHQ"],
                  ["upload", "Galerie/Ordner"],
                  ["url", "Link"],
                ] as ["creahq" | "upload" | "url", string][]
              ).map(([source, label]) => (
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

            {value.imageUrl && (
              <div className="flex items-center gap-2 rounded-xl border border-border p-1.5">
                <img src={value.imageUrl} alt="" className="h-12 w-20 shrink-0 rounded-lg bg-brand-soft object-cover" />
                <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">{value.imageUrl}</span>
                <button
                  type="button"
                  onClick={() => set("imageUrl", "")}
                  aria-label="Bild entfernen"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-brand-soft hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {mediaSource === "creahq" ? (
              isPatchNote ? (
                pickersLoading ? (
                  <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                    Produkte laden …
                  </p>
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
              ) : (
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
                    <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                      Medien laden …
                    </p>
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
                          if (item.kind === "product") pickProductImage(item.id);
                          else pickShopImage(item.id);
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
                    Ein Klick übernimmt nur das Bild.
                  </p>
                </div>
              )
            ) : mediaSource === "upload" ? (
              <UploadButton onUploaded={(url) => set("imageUrl", url)} />
            ) : (
              <Field label={isVideo ? "Vorschaubild (Poster, optional)" : "Bild-URL (https://)"}>
                <input
                  className={inputCls}
                  value={value.imageUrl}
                  placeholder="https://…/bild.jpg"
                  onChange={(e) => set("imageUrl", e.target.value)}
                />
              </Field>
            )}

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
          </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Button-Text">
              <input
                className={inputCls}
                value={value.ctaLabel}
                maxLength={HERO_SLIDE_LIMITS.ctaLabel}
                onChange={(e) => set("ctaLabel", e.target.value)}
              />
            </Field>
            {flow.link ? (
              <Field label="Ziel-Link">
                <input
                  className={inputCls}
                  required
                  value={value.href}
                  placeholder="/browse"
                  onChange={(e) => set("href", e.target.value)}
                />
              </Field>
            ) : (
              <Field label="Ziel-Link (automatisch)">
                <input
                  className={inputCls}
                  readOnly
                  value={value.href}
                  placeholder="Produkt oder Shop wählen"
                />
              </Field>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={value.active}
              onChange={(e) => set("active", e.target.checked)}
              className="h-4 w-4 accent-[var(--brand)]"
            />
            Aktiv auf Startseite
          </label>
        </Section>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
        {stepIndex > 0 && (
          <button
            type="button"
            onClick={goBack}
            className="inline-flex min-h-10 items-center gap-1 rounded-full border border-border px-4 text-sm font-bold text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" /> Zurück
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="min-h-10 rounded-full px-3 text-sm font-bold text-muted-foreground hover:text-foreground"
        >
          Abbrechen
        </button>
        <span className="flex-1" />
        {!isLastStep ? (
          <button
            type="button"
            onClick={goNext}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground"
          >
            Weiter <ChevronRight className="h-4 w-4" />
          </button>
        ) : (
          <button type="submit" className="min-h-10 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground">
            Übernehmen
          </button>
        )}
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        „Übernehmen“ setzt den Slide in die Vorschau. Erst „Änderungen veröffentlichen“ macht ihn auf der Startseite live.
      </p>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border p-2.5">
      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{title}</span>
      {children}
    </div>
  );
}

function LayoutGlyph({ layout }: { layout: HeroSlide["layout"] }) {
  const align = layout === "center" || layout === "bottom_center" ? "items-center" : "items-start";
  const justify = layout === "center" ? "justify-center" : layout === "top_left" ? "justify-start" : "justify-end";
  return (
    <span
      aria-hidden
      className={`flex h-4 w-4 flex-col gap-0.5 rounded-sm border border-current p-0.5 ${justify} ${align}`}
    >
      <span className="block h-0.5 w-2.5 rounded-full bg-current" />
      <span className="block h-0.5 w-1.5 rounded-full bg-current opacity-60" />
    </span>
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
      <p className="text-[10px] text-muted-foreground">
        PNG, JPG, WebP oder GIF, höchstens 8 MB. Das Bild landet direkt im Speicher von CreaHQ.
      </p>
    </div>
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
        product.title.toLowerCase().includes(needle) || (product.seller_handle ?? "").toLowerCase().includes(needle),
    );
  }, [available, query]);
  const shown = filtered.slice(0, 60);

  if (loading) {
    return (
      <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">Produkte laden …</p>
    );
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
                      <span className="grid h-full w-full place-items-center text-[10px] text-muted-foreground">
                        Kein Bild
                      </span>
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
        <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
          Kein Shop gefunden.
        </p>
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
                      <span
                        aria-hidden
                        className="block h-full w-full bg-gradient-to-br from-brand-soft to-surface-warm"
                      />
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
                      <span className="block truncate text-xs font-bold text-foreground">
                        {shop.display_name || `@${handle}`}
                      </span>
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

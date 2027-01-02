import { useDeferredValue, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Code2, Crown, Loader2, Lock, Maximize2, Minimize2, Monitor, Palette, Plus, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { parseTheme, parseBadges, TEMPLATES, CARD_FX_OPTIONS, BADGE_STYLES, PRO_BADGES, type ShopTheme, type ShopBadge, isProActive } from "@/lib/shopTheme";
import { parseShopCode, CODE_CHEATSHEET } from "@/lib/shopCode";
import { ShopCustomContent } from "./ShopCustomContent";
import { ShopView, type ShopViewData } from "./ShopView";
import { fetchShopByHandle } from "@/lib/listings.functions";
import { PRO_MONTHLY_PRICE_LABEL } from "@/lib/tax-rules";

type StudioTab = "code" | "design" | "lovable";
const field = "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none disabled:cursor-not-allowed disabled:opacity-50";

export function ShopDesignEditor({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const [isPro, setIsPro] = useState(false);
  const [data, setData] = useState<ShopViewData | null>(null);
  const [raw, setRaw] = useState<Record<string, unknown>>({});
  const [theme, setTheme] = useState<ShopTheme | null>(null);
  const [badges, setBadges] = useState<ShopBadge[]>([]);
  const [tab, setTab] = useState<StudioTab>("code");
  const [language, setLanguage] = useState<"html" | "css">("html");
  const [html, setHtml] = useState("");
  const [css, setCss] = useState("");
  const liveHtml = useDeferredValue(html);
  const liveCss = useDeferredValue(css);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [device, setDevice] = useState<"phone" | "desktop">("desktop");
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [previewBig, setPreviewBig] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("handle,is_pro,pro_expires_at,shop_theme,shop_badges")
        .eq("id", userId)
        .single();
      if (profileError || !profile?.handle) throw new Error("Dein Shop konnte nicht geladen werden.");
      const shop = await fetchShopByHandle({ data: { handle: profile.handle } });
      if (!shop) throw new Error("Dein Shop konnte nicht geladen werden.");
      if (!active) return;
      const pro = isProActive(profile.is_pro, profile.pro_expires_at);
      const storedTheme = (profile.shop_theme && typeof profile.shop_theme === "object" ? profile.shop_theme : {}) as Record<string, unknown>;
      const code = parseShopCode(storedTheme, pro);
      setIsPro(pro);
      setRaw(storedTheme);
      setData(shop);
      setTheme(parseTheme(storedTheme, pro));
      setBadges(parseBadges(profile.shop_badges, pro));
      setHtml(code.html);
      setCss(code.css);
    }
    void load().catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Shop konnte nicht geladen werden.");
    });
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    function guard(event: BeforeUnloadEvent) {
      if (dirty) event.preventDefault();
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  const change = () => {
    setDirty(true);
    setRightsConfirmed(false);
  };
  async function save() {
    if (!theme || !isPro || saving || !rightsConfirmed) return;
    setSaving(true);
    try {
      const themeWithoutLegacyBlocks = Object.fromEntries(
        Object.entries(raw).filter(([key]) => key !== "blocks" && key !== "mode"),
      );
      const shop_theme = { ...themeWithoutLegacyBlocks, ...theme, customHtml: html, customCss: css };
      const safeBadges = parseBadges(badges, true);
      const { error: saveError } = await supabase
        .from("profiles")
        .update({ shop_theme, shop_badges: safeBadges })
        .eq("id", userId);
      if (saveError) throw saveError;
      setRaw(shop_theme);
      setDirty(false);
      setRightsConfirmed(false);
      await queryClient.invalidateQueries({ queryKey: ["shop"] });
      toast.success("Shop veröffentlicht.");
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : "Speichern fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  }

  const previewData = data && theme
    ? { ...data, profile: { ...data.profile, shop_theme: { ...raw, ...theme }, shop_badges: badges } }
    : null;
  const tabs: { id: StudioTab; label: string; icon: typeof Code2 }[] = [
    { id: "code", label: "Code", icon: Code2 },
    { id: "design", label: "Banner & Design", icon: Palette },
    { id: "lovable", label: "Bausteine & Import", icon: Lock },
  ];

  return (
    <section aria-label="Shop-Studio" className="fixed inset-0 z-50 flex min-w-0 flex-col bg-background text-foreground">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            asChild
            title="Zurück zu deinem Shop"
          >
            <Link
              to="/einstellungen"
              search={{ section: "shop" }}
              onClick={(event) => {
                if (dirty && !window.confirm("Ungespeicherte Änderungen verwerfen?")) event.preventDefault();
              }}
            >
              <ArrowLeft />
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={paletteOpen ? "Menü einklappen" : "Menü öffnen"}
            title={paletteOpen ? "Menü einklappen" : "Menü öffnen"}
            onClick={() => setPaletteOpen((open) => !open)}
          >
            <Palette />
          </Button>
          <h1 className="truncate text-lg font-semibold">Shop-Studio</h1>
          {isPro && <Crown className="h-4 w-4 shrink-0 text-gold-foreground" />}
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-md border border-border p-0.5" aria-label="Vorschaugröße">
            <Button variant={device === "desktop" ? "secondary" : "ghost"} size="icon" aria-label="Desktop-Vorschau" title="Desktop" onClick={() => setDevice("desktop")}><Monitor /></Button>
            <Button variant={device === "phone" ? "secondary" : "ghost"} size="icon" aria-label="Handy-Vorschau" title="Handy" onClick={() => { setDevice("phone"); setPaletteOpen(false); }}><Smartphone /></Button>
            <Button variant={previewBig ? "secondary" : "ghost"} size="icon" aria-label={previewBig ? "Vorschau verkleinern" : "Vorschau groß anzeigen"} title={previewBig ? "Vorschau verkleinern" : "Groß ansehen"} onClick={() => setPreviewBig((open) => !open)}>
              {previewBig ? <Minimize2 /> : <Maximize2 />}
            </Button>
          </div>
          {isPro ? (
            <Button onClick={() => void save()} disabled={saving || !data || !dirty || !rightsConfirmed} title={!rightsConfirmed ? "Bitte zuerst die Bestätigung zur Code-Sicherheit aktivieren." : undefined}>
              {saving ? <Loader2 className="animate-spin" /> : <Check />}
              <span>{saving ? "Speichert …" : "Veröffentlichen"}</span>
            </Button>
          ) : (
            <Button asChild><Link to="/pro">Pro freischalten</Link></Button>
          )}
        </div>
      </header>

      {error ? <p role="alert" className="p-6 text-destructive">{error}</p> : !previewData ? (
        <div className="flex flex-1 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : (
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {paletteOpen && !previewBig && <button type="button" aria-label="Werkzeugmenü schließen" onClick={() => setPaletteOpen(false)} className="absolute inset-0 z-10 bg-foreground/30 lg:hidden" />}
          {paletteOpen && !previewBig && (
            <aside
              aria-label="Shop-Werkzeuge"
              className={`absolute inset-y-0 left-0 z-20 flex max-w-full flex-col border-r border-border bg-card shadow lg:static lg:shrink-0 ${tab === "code" ? "w-[min(30rem,92vw)] lg:w-[min(26rem,34vw)]" : "w-[min(26rem,92vw)] lg:w-[min(22rem,30vw)]"}`}
            >
              {!isPro && (
                <div className="m-3 rounded-2xl border border-brand/20 bg-brand-soft/50 p-4">
                  <div className="flex items-start gap-3">
                    <Crown className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
                    <div className="min-w-0">
                      <p className="text-sm leading-relaxed text-brand-ink">Schalte CreaHQ Pro für {PRO_MONTHLY_PRICE_LABEL}/Monat frei, um deinen Shop individuell mit HTML/CSS und exklusiven Designs zu gestalten.</p>
                      <Button asChild size="sm" className="mt-3"><Link to="/pro">Zu CreaHQ Pro</Link></Button>
                    </div>
                  </div>
                </div>
              )}
              <div className="flex shrink-0 flex-wrap gap-1 border-b border-border p-2">
                {tabs.map(({ id, label, icon: Icon }) => (
                  <Button key={id} variant={tab === id ? "secondary" : "ghost"} size="sm" className="min-h-10" onClick={() => setTab(id)}>
                    <Icon className="h-4 w-4" />{label}
                  </Button>
                ))}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                {tab === "code" && (
                  <fieldset disabled={!isPro} className="flex min-h-full flex-col gap-3 disabled:opacity-60">
                    <legend className="sr-only">HTML- und CSS-Editor</legend>
                    <div className="rounded-xl border border-border bg-surface p-3 text-xs leading-5 text-muted-foreground">
                      <p>Der obere Shop-Bereich bleibt immer einheitlich und sicher.</p>
                      <p>Dein Pro-Design beginnt unterhalb deines Shop-Kopfs.</p>
                      <p>Impressum, Shop-Kopf, Preise, Kauf-Buttons und Melde-Button bleiben immer sichtbar und liegen außerhalb deines Codes. Ausblenden oder Überdecken per CSS ist gesperrt.</p>
                      <p>Fremde Bild-URLs und CSS-url() auf andere Hosts werden blockiert (Schutz vor IP-Weitergabe an Dritte). Erlaubt sind nur CreaHQ-Bilder, relative Pfade und data:image-Dateien.</p>
                    </div>
                    <div className="flex gap-2">
                      <Button type="button" variant={language === "html" ? "secondary" : "ghost"} onClick={() => setLanguage("html")}>HTML</Button>
                      <Button type="button" variant={language === "css" ? "secondary" : "ghost"} onClick={() => setLanguage("css")}>CSS</Button>
                    </div>
                    <textarea
                      aria-label={`${language.toUpperCase()}-Code`}
                      value={language === "html" ? html : css}
                      maxLength={20000}
                      onChange={(event) => {
                        change();
                        if (language === "html") setHtml(event.target.value);
                        else setCss(event.target.value);
                      }}
                      className={`${field} min-h-[min(55vh,600px)] flex-1 resize-none font-mono leading-6`}
                      spellCheck={false}
                      placeholder={language === "html" ? "<section>\n  <h2>Dein Shop</h2>\n</section>" : "h2 {\n  color: #6938ef;\n}"}
                    />
                    <div className="flex justify-between gap-3 text-xs text-muted-foreground" aria-live="polite">
                      <span>{language.toUpperCase()}</span>
                      <span>{(language === "html" ? html : css).length.toLocaleString("de-DE")} / 20.000 Zeichen</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {CODE_CHEATSHEET.map((item) => (
                        <Button
                          key={item.label}
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!isPro}
                          onClick={() => {
                            change();
                            if (item.code.startsWith("<")) {
                              setLanguage("html");
                              setHtml((value) => `${value}${value ? "\n" : ""}${item.code}`.slice(0, 20000));
                            } else {
                              setLanguage("css");
                              setCss((value) => `${value}${value ? "\n" : ""}${item.code}`.slice(0, 20000));
                            }
                          }}
                        >
                          <Plus />{item.label}
                        </Button>
                      ))}
                    </div>
                  </fieldset>
                )}
                {tab === "design" && (
                  <fieldset disabled={!isPro} className="space-y-5 disabled:opacity-60">
                    <legend className="sr-only">Design und Badges</legend>
                    <label className="block text-sm font-medium">
                      Akzentfarbe
                      <input type="color" value={theme?.accent ?? "#7c3aed"} onChange={(event) => { if (theme) { change(); setTheme({ ...theme, accent: event.target.value, template: null }); } }} className="mt-2 h-11 w-full disabled:cursor-not-allowed" />
                    </label>
                    <label className="block text-sm font-medium">
                      Produktanimation
                      <select value={theme?.cardFx ?? "zoom"} className={`${field} mt-2`} onChange={(event) => { if (theme) { change(); setTheme({ ...theme, cardFx: event.target.value as ShopTheme["cardFx"] }); } }}>
                        {CARD_FX_OPTIONS.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
                      </select>
                    </label>
                    <label className="block text-sm font-medium">
                      Shop-Mitteilung
                      <input value={theme?.marquee ?? ""} maxLength={120} className={`${field} mt-2`} onChange={(event) => { if (theme) { change(); setTheme({ ...theme, marquee: event.target.value }); } }} />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {TEMPLATES.map((template) => <Button key={template.key} type="button" variant="outline" onClick={() => { if (theme) { change(); setTheme({ ...theme, ...template.theme, template: template.key, marquee: template.marquee }); } }}>{template.label}</Button>)}
                    </div>
                    <h2 className="text-sm font-semibold">Badges ({badges.length}/{PRO_BADGES})</h2>
                    {badges.map((badge, index) => (
                      <div key={index} className="flex flex-wrap gap-2">
                        <input aria-label={`Badge ${index + 1}`} maxLength={32} className={field} value={badge.text} onChange={(event) => { change(); setBadges((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, text: event.target.value } : item)); }} />
                        <select aria-label="Badge-Stil" className={`${field} flex-1`} value={badge.style} onChange={(event) => { change(); setBadges((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, style: event.target.value as ShopBadge["style"] } : item)); }}>
                          {BADGE_STYLES.map((style) => <option key={style.key} value={style.key}>{style.label}</option>)}
                        </select>
                        <Button type="button" size="icon" variant="ghost" aria-label="Badge löschen" onClick={() => { change(); setBadges((current) => current.filter((_, itemIndex) => itemIndex !== index)); }}><Trash2 /></Button>
                      </div>
                    ))}
                    <Button type="button" variant="outline" disabled={badges.length >= PRO_BADGES} onClick={() => { change(); setBadges((current) => [...current, { emoji: "", text: "", style: "minimal" }]); }}><Plus />Badge hinzufügen</Button>
                  </fieldset>
                )}
                {tab === "lovable" && (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-brand/20 bg-brand-soft/50 p-4">
                      <div className="flex items-center gap-2 font-semibold text-brand-ink"><Lock className="h-4 w-4" />Lovable-Shop-Import</div>
                      <p className="mt-2 text-sm text-muted-foreground">Importiere später dein Shop-Design aus einem Lovable-Projekt.</p>
                    </div>
                    <label className="block text-sm font-medium">
                      Lovable-URL oder Projekt
                      <input disabled value="" placeholder="Demnächst verfügbar" className={`${field} mt-2`} />
                    </label>
                    <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-2 text-xs font-semibold text-muted-foreground">
                      <Lock className="h-3.5 w-3.5" />Demnächst verfügbar – aktuell in Prüfung zur Code-Sicherheit
                    </p>
                  </div>
                )}
              </div>
              {isPro && (
                <div className="shrink-0 border-t border-border p-3">
                  <label className="flex items-start gap-3 rounded-xl border border-border bg-surface p-3 text-xs leading-relaxed text-brand-ink">
                    <input
                      type="checkbox"
                      checked={rightsConfirmed}
                      onChange={(event) => setRightsConfirmed(event.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
                    />
                    <span>
                      Ich bestätige, dass dieser Code keine Schadsoftware, keine Tracking-Links, keine Fake-Logins und keine fremden Marken-/Urheberrechte verletzt.
                    </span>
                  </label>
                </div>
              )}
              <div className="shrink-0 border-t border-border p-3 text-xs text-muted-foreground" role="status">{dirty ? "Ungespeicherte Änderungen" : "Alles gespeichert"}</div>
            </aside>
          )}
          <main aria-label="Live-Shop" className="min-w-0 flex-1 overflow-y-auto bg-card">
            <div className={`mx-auto min-h-full ${device === "phone" ? "w-full max-w-[390px] border-x border-border bg-background shadow-xl" : "w-full"}`}>
              <ShopView
                data={previewData}
                phonePreview={device === "phone"}
                editingContent={isPro ? <ShopCustomContent code={{ html: liveHtml, css: liveCss }} /> : <></>}
              />
            </div>
          </main>
        </div>
      )}
    </section>
  );
}

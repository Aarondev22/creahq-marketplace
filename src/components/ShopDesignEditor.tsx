import { useEffect, useState, useDeferredValue } from "react";
import { Link } from "@tanstack/react-router";
import { Code2, Puzzle, Plus, Trash2, Check, Crown, PanelLeftClose, PanelLeftOpen, Monitor, Smartphone, ArrowLeft, ArrowUp, ArrowDown, Palette, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { parseTheme, parseBadges, TEMPLATES, CARD_FX_OPTIONS, BADGE_STYLES, PRO_BADGES, type ShopTheme, type ShopBadge, isProActive } from "@/lib/shopTheme";
import { parseShopCode, CODE_CHEATSHEET, MAX_BLOCKS, type ShopBlock } from "@/lib/shopCode";
import { ShopCustomContent } from "./ShopCustomContent";
import { ShopView, type ShopViewData } from "./ShopView";
import { fetchShopByHandle } from "@/lib/listings.functions";

const NEW_BLOCK: Record<ShopBlock["type"], ShopBlock> = {
  heading: { type: "heading", title: "Überschrift" },
  text: { type: "text", title: "Über uns", body: "" },
  banner: { type: "banner", title: "Willkommen", body: "" },
  quote: { type: "quote", text: "", author: "" },
  faq: { type: "faq", q: "Frage?", a: "" },
  image: { type: "image", url: "" },
  button: { type: "button", label: "Mehr erfahren", url: "https://" },
  divider: { type: "divider" },
  spacer: { type: "spacer", height: 32 },
};
const BLOCK_LABEL: Record<ShopBlock["type"], string> = {
  heading: "Überschrift",
  text: "Text",
  banner: "Banner",
  quote: "Kundenstimme",
  faq: "FAQ",
  image: "Bild",
  button: "Link-Button",
  divider: "Trennlinie",
  spacer: "Abstand",
};
const field = "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none";

export function ShopDesignEditor({ userId }: { userId: string }) {
  const [isPro, setIsPro] = useState(false);
  const [data, setData] = useState<ShopViewData | null>(null);
  const [raw, setRaw] = useState<Record<string, unknown>>({});
  const [theme, setTheme] = useState<ShopTheme | null>(null);
  const [badges, setBadges] = useState<ShopBadge[]>([]);
  const [mode, setMode] = useState<"code" | "blocks">("blocks");
  const [tab, setTab] = useState<"blocks" | "code" | "design">("blocks");
  const [language, setLanguage] = useState<"html" | "css">("html");
  const [html, setHtml] = useState("");
  const [css, setCss] = useState("");
  const liveHtml = useDeferredValue(html);
  const liveCss = useDeferredValue(css);
  const [blocks, setBlocks] = useState<ShopBlock[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [device, setDevice] = useState<"phone" | "desktop">("desktop");
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: profile, error: profileError } = await supabase.from("profiles").select("handle,is_pro,pro_expires_at,shop_theme,shop_badges").eq("id", userId).single();
      if (profileError || !profile?.handle) throw new Error("Dein Shop konnte nicht geladen werden.");
      const shop = await fetchShopByHandle({ data: { handle: profile.handle } });
      if (!shop) throw new Error("Dein Shop konnte nicht geladen werden.");
      if (!active) return;
      const pro = isProActive(profile.is_pro, profile.pro_expires_at);
      const r = (profile.shop_theme && typeof profile.shop_theme === "object" ? profile.shop_theme : {}) as Record<string, unknown>;
      const c = parseShopCode(r, pro);
      setIsPro(pro); setRaw(r); setData(shop); setTheme(parseTheme(r, pro)); setBadges(parseBadges(profile.shop_badges, pro));
      setMode(c.html ? c.mode : "blocks"); setTab(c.html ? "code" : "blocks"); setHtml(c.html); setCss(c.css); setBlocks(c.blocks);
    }
    void load().catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Shop konnte nicht geladen werden."); });
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    function guard(event: BeforeUnloadEvent) { if (dirty) event.preventDefault(); }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  const change = () => setDirty(true);
  async function save() {
    if (!theme || !isPro) return;
    setSaving(true);
    try {
      const shop_theme = { ...raw, ...theme, mode, customHtml: html, customCss: css, blocks };
      const safeBadges = parseBadges(badges, true);
      const { error } = await supabase.from("profiles").update({ shop_theme, shop_badges: safeBadges }).eq("id", userId);
      if (error) throw error;
      setDirty(false); toast.success("Shop veröffentlicht.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Speichern fehlgeschlagen."); }
    finally { setSaving(false); }
  }
  const setB = (i: number, b: ShopBlock) => { change(); setBlocks((current) => current.map((x, j) => j === i ? b : x)); };
  function addBlock(type: ShopBlock["type"], index = blocks.length) {
    if (!isPro || blocks.length >= MAX_BLOCKS) return;
    change(); setMode("blocks"); setTab("blocks");
    setBlocks((current) => { const next = [...current]; next.splice(index, 0, { ...NEW_BLOCK[type] }); return next; }); setSelected(index);
  }
  function moveBlock(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || to >= blocks.length) return;
    change(); setBlocks((current) => { const next = [...current]; const moved = next.splice(from, 1)[0]; if (!moved) return current; next.splice(to, 0, moved); return next; }); setSelected(to);
  }
  function drop(event: React.DragEvent, index: number) {
    event.preventDefault(); event.stopPropagation();
    const type = event.dataTransfer.getData("application/x-creahq-block");
    if (Object.prototype.hasOwnProperty.call(NEW_BLOCK, type)) { addBlock(type as ShopBlock["type"], index); return; }
    const source = event.dataTransfer.getData("application/x-creahq-index");
    if (source && Number.isInteger(Number(source))) moveBlock(Number(source), Math.min(index, blocks.length - 1));
  }
  const b = selected === null ? null : blocks[selected];
  const previewData = data && theme ? { ...data, profile: { ...data.profile, shop_theme: { ...raw, ...theme }, shop_badges: badges } } : null;

  return <section aria-label="Shop-Studio" className="fixed inset-0 z-50 flex min-w-0 flex-col bg-background text-foreground">
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-3">
      <div className="flex min-w-0 items-center gap-2">
        <Button variant="ghost" size="icon" asChild title="Zurück zu deinem Shop"><Link to="/einstellungen" search={{ section: "shop" }} onClick={(e) => { if (dirty && !window.confirm("Ungespeicherte Änderungen verwerfen?")) e.preventDefault(); }}><ArrowLeft /></Link></Button>
        {isPro && <Button variant="ghost" size="icon" aria-label={paletteOpen ? "Menü einklappen" : "Menü öffnen"} title={paletteOpen ? "Menü einklappen" : "Menü öffnen"} onClick={() => setPaletteOpen(!paletteOpen)}>{paletteOpen ? <PanelLeftClose /> : <PanelLeftOpen />}</Button>}
        <h1 className="truncate text-lg font-semibold">Shop-Studio</h1>
        {isPro && <Crown className="h-4 w-4 shrink-0 text-gold-foreground" />}
      </div>
      <div className="flex items-center gap-2">
        <div className="flex items-center rounded-md border border-border p-0.5" aria-label="Vorschaugröße">
          <Button variant={device === "desktop" ? "secondary" : "ghost"} size="icon" aria-label="Desktop-Vorschau" title="Desktop" onClick={() => setDevice("desktop")}><Monitor /></Button>
          <Button variant={device === "phone" ? "secondary" : "ghost"} size="icon" aria-label="Handy-Vorschau" title="Handy" onClick={() => { setDevice("phone"); setPaletteOpen(false); }}><Smartphone /></Button>
        </div>
        {isPro ? <Button onClick={save} disabled={saving || !data || !dirty}>{saving ? <Loader2 className="animate-spin" /> : <Check />}<span>{saving ? "Speichert …" : "Veröffentlichen"}</span></Button> : <Button asChild variant="outline"><Link to="/einstellungen" search={{ section: "shop" }}>Shop bearbeiten</Link></Button>}
      </div>
    </header>
    {error ? <p role="alert" className="p-6 text-destructive">{error}</p> : !previewData ? <div className="flex flex-1 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div> :
    <div className="relative flex min-h-0 flex-1 overflow-hidden">
      {isPro && paletteOpen && <button type="button" aria-label="Werkzeugmenü schließen" onClick={() => setPaletteOpen(false)} className="absolute inset-0 z-10 bg-black/30 lg:hidden" />}
      {isPro && paletteOpen && <aside aria-label="Shop-Werkzeuge" className={`absolute inset-y-0 left-0 z-20 flex max-w-full flex-col border-r border-border bg-card shadow lg:static lg:shrink-0 ${tab === "code" ? "w-[min(32rem,85vw)] lg:w-[36%]" : "w-80"}`}>
        <div className="flex shrink-0 gap-1 border-b border-border p-2">
          <Button variant={tab === "blocks" ? "secondary" : "ghost"} onClick={() => { setTab("blocks"); setMode("blocks"); change(); }}><Puzzle />Bausteine</Button>
          <Button variant={tab === "code" ? "secondary" : "ghost"} onClick={() => { setTab("code"); setMode("code"); change(); }}><Code2 />Code</Button>
          <Button variant={tab === "design" ? "secondary" : "ghost"} size="icon" title="Design & Badges" aria-label="Design & Badges" onClick={() => setTab("design")}><Palette /></Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {tab === "code" && <div className="flex min-h-full flex-col gap-3">
            <div className="flex gap-2"><Button variant={language === "html" ? "secondary" : "ghost"} onClick={() => setLanguage("html")}>HTML</Button><Button variant={language === "css" ? "secondary" : "ghost"} onClick={() => setLanguage("css")}>CSS</Button></div>
            <textarea aria-label={`${language.toUpperCase()}-Code`} value={language === "html" ? html : css} maxLength={20000} onChange={(e) => { change(); if (language === "html") setHtml(e.target.value); else setCss(e.target.value); }} className={`${field} min-h-[min(60vh,600px)] flex-1 resize-none font-mono leading-6`} spellCheck={false} />
            <div className="flex flex-wrap gap-1">{CODE_CHEATSHEET.map((c) => <Button key={c.label} size="sm" variant="outline" onClick={() => { change(); if (c.code.startsWith("<")) { setLanguage("html"); setHtml((v) => v + "\n" + c.code); } else { setLanguage("css"); setCss((v) => v + "\n" + c.code); } }}><Plus />{c.label}</Button>)}</div>
          </div>}
          {tab === "blocks" && <div className="space-y-5">
            <div className="grid grid-cols-2 gap-2">{(Object.keys(NEW_BLOCK) as ShopBlock["type"][]).map((type) => <Button key={type} variant="outline" className="h-12 justify-start whitespace-normal text-left" draggable={blocks.length < MAX_BLOCKS} onDragStart={(e) => { e.dataTransfer.setData("application/x-creahq-block", type); e.dataTransfer.effectAllowed = "copy"; }} disabled={blocks.length >= MAX_BLOCKS} onClick={() => addBlock(type)}><Plus />{BLOCK_LABEL[type]}</Button>)}</div>
            <p className="text-xs text-muted-foreground">{blocks.length} / {MAX_BLOCKS}</p>
            {b && selected !== null && <div className="space-y-3 border-t border-border pt-4">
              <h2 className="font-semibold">{BLOCK_LABEL[b.type]}</h2>
                  {b.type === "heading" && <input value={b.title} onChange={(e) => setB(selected, { ...b, title: e.target.value })} className={field} placeholder="Überschrift" />}
                  {b.type === "text" && (<><input value={b.title} onChange={(e) => setB(selected, { ...b, title: e.target.value })} className={field} placeholder="Titel" /><textarea value={b.body} onChange={(e) => setB(selected, { ...b, body: e.target.value })} className={field} rows={3} placeholder="Text" /></>)}
                  {b.type === "banner" && (<><input value={b.title} onChange={(e) => setB(selected, { ...b, title: e.target.value })} className={field} placeholder="Banner-Titel" /><textarea value={b.body} onChange={(e) => setB(selected, { ...b, body: e.target.value })} className={field} rows={3} placeholder="Banner-Text" /></>)}
                  {b.type === "quote" && (<><textarea value={b.text} onChange={(e) => setB(selected, { ...b, text: e.target.value })} className={field} rows={2} placeholder="Zitat" /><input value={b.author} onChange={(e) => setB(selected, { ...b, author: e.target.value })} className={field} placeholder="Name" /></>)}
                  {b.type === "faq" && (<><input value={b.q} onChange={(e) => setB(selected, { ...b, q: e.target.value })} className={field} placeholder="Frage" /><textarea value={b.a} onChange={(e) => setB(selected, { ...b, a: e.target.value })} className={field} rows={2} placeholder="Antwort" /></>)}
                  {b.type === "image" && <input value={b.url} onChange={(e) => setB(selected, { ...b, url: e.target.value })} className={field} placeholder="https://… Bild-Link" />}
                  {b.type === "button" && (<><input value={b.label} onChange={(e) => setB(selected, { ...b, label: e.target.value })} className={field} placeholder="Button-Text" /><input value={b.url} onChange={(e) => setB(selected, { ...b, url: e.target.value })} className={field} placeholder="https://… Ziel-Link" /></>)}
                  {b.type === "spacer" && <label className="block text-xs text-muted-foreground">Abstand in Pixeln<input type="number" min={8} max={128} value={b.height} onChange={(e) => setB(selected, { ...b, height: Number(e.target.value) })} className={`${field} mt-1`} /></label>}

              <div className="flex gap-2"><Button size="icon" variant="outline" title="Nach oben" aria-label="Baustein nach oben" disabled={selected === 0} onClick={() => moveBlock(selected, selected - 1)}><ArrowUp /></Button><Button size="icon" variant="outline" title="Nach unten" aria-label="Baustein nach unten" disabled={selected === blocks.length - 1} onClick={() => moveBlock(selected, selected + 1)}><ArrowDown /></Button><Button size="icon" variant="destructive" title="Baustein löschen" aria-label="Baustein löschen" onClick={() => { change(); setBlocks((c) => c.filter((_, i) => i !== selected)); setSelected(null); }}><Trash2 /></Button></div>
            </div>}
          </div>}
          {tab === "design" && <div className="space-y-5">
            <label className="block text-sm font-medium">Akzentfarbe<input type="color" value={theme?.accent} onChange={(e) => { if (theme) { change(); setTheme({ ...theme, accent: e.target.value, template: null }); } }} className="mt-2 h-11 w-full" /></label>
            <label className="block text-sm font-medium">Produktanimation<select value={theme?.cardFx} className={`${field} mt-2`} onChange={(e) => { if (theme) { change(); setTheme({ ...theme, cardFx: e.target.value as ShopTheme["cardFx"] }); } }}>{CARD_FX_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</select></label>
            <label className="block text-sm font-medium">Shop-Mitteilung<input value={theme?.marquee} maxLength={120} className={`${field} mt-2`} onChange={(e) => { if (theme) { change(); setTheme({ ...theme, marquee: e.target.value }); } }} /></label>
            <div className="flex flex-wrap gap-2">{TEMPLATES.map((t) => <Button key={t.key} variant="outline" onClick={() => { if (theme) { change(); setTheme({ ...theme, ...t.theme, template: t.key, marquee: t.marquee }); } }}>{t.label}</Button>)}</div>
            <h2 className="text-sm font-semibold">Badges ({badges.length}/{PRO_BADGES})</h2>
            {badges.map((badge, i) => <div key={i} className="flex flex-wrap gap-2"><input aria-label={`Badge ${i + 1}`} maxLength={32} className={field} value={badge.text} onChange={(e) => { change(); setBadges((c) => c.map((x, j) => j === i ? { ...x, text: e.target.value } : x)); }} /><select aria-label="Badge-Stil" className={`${field} flex-1`} value={badge.style} onChange={(e) => { change(); setBadges((c) => c.map((x, j) => j === i ? { ...x, style: e.target.value as ShopBadge["style"] } : x)); }}>{BADGE_STYLES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select><Button size="icon" variant="ghost" aria-label="Badge löschen" onClick={() => { change(); setBadges((c) => c.filter((_, j) => j !== i)); }}><Trash2 /></Button></div>)}
            <Button variant="outline" disabled={badges.length >= PRO_BADGES} onClick={() => { change(); setBadges((c) => [...c, { emoji: "", text: "", style: "minimal" }]); }}><Plus />Badge</Button>
          </div>}
        </div>
        <div className="border-t border-border p-3 text-xs text-muted-foreground" role="status">{dirty ? "Ungespeicherte Änderungen" : "Alles gespeichert"}</div>
      </aside>}
      <main aria-label="Live-Shop" className="min-w-0 flex-1 overflow-y-auto bg-card" onDragOver={(e) => { if (isPro && mode === "blocks") e.preventDefault(); }} onDrop={(e) => { if (isPro && mode === "blocks") drop(e, blocks.length); }}>
        <div className={`mx-auto min-h-full ${device === "phone" ? "w-full max-w-[390px] border-x border-border" : "w-full"}`}>
          <ShopView data={previewData} editingContent={isPro && mode === "blocks" ? <section className="mt-8 min-h-24" aria-label="Shop-Bausteine">{blocks.map((block, i) => <div key={i} className={`group relative cursor-pointer border-2 ${selected === i ? "border-brand" : "border-transparent hover:border-border"}`} draggable onDragStart={(e) => e.dataTransfer.setData("application/x-creahq-index", String(i))} onDrop={(e) => drop(e, i)} onDragOver={(e) => e.preventDefault()} onClick={() => { setSelected(i); setTab("blocks"); setPaletteOpen(true); }}><ShopCustomContent code={{ mode: "blocks", html: "", css: "", blocks: [block] }} /></div>)}</section> : isPro ? <ShopCustomContent code={{ mode: "code", html: liveHtml, css: liveCss, blocks: [] }} /> : <></>} />
        </div>
      </main>
    </div>}
  </section>;
}

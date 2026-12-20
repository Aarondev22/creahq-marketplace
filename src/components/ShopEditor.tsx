import { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Check, Store, ArrowUp, ArrowDown, Loader2, Trash2 } from "lucide-react";
import { SHOP_MODULE_TYPES, parseShopModules, type ShopModule, type ShopModuleType } from "@/lib/shopModules";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

const SIGNED_TTL = 60 * 60 * 24 * 365;

type SectionKey = "highlight" | "listings";
const SECTION_LABEL: Record<SectionKey, string> = {
  highlight: "Highlight-Produkt",
  listings: "Schaufenster (alle Produkte)",
};

type MyListing = { id: string; title: string };

export function ShopEditor({ userId }: { userId: string }) {
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [sections, setSections] = useState<SectionKey[]>(["highlight", "listings"]);
  const [highlight, setHighlight] = useState<string>("");
  const [modules, setModules] = useState<ShopModule[]>([]);
  const [rawTheme, setRawTheme] = useState<Record<string, unknown>>({});
  const [listings, setListings] = useState<MyListing[]>([]);
  const [handle, setHandle] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"avatar" | "banner" | null>(null);
  const avatarInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      const { data: p } = await supabase
        .from("profiles")
        .select("bio,avatar_url,banner_url,shop_sections,highlight_listing_id,handle,display_name,shop_theme")
        .eq("id", userId)
        .maybeSingle();
      if (p) {
        setBio(p.bio ?? "");
        setAvatarUrl(p.avatar_url ?? null);
        setBannerUrl(p.banner_url ?? null);
        setHandle(p.handle ?? null);
        setDisplayName(p.display_name ?? "");
        const s = (p.shop_sections as string[] | null) ?? [];
        if (s.length > 0) setSections(s.filter((x): x is SectionKey => x === "highlight" || x === "listings"));
        setHighlight(p.highlight_listing_id ?? "");
        const theme = (p.shop_theme && typeof p.shop_theme === "object" ? p.shop_theme : {}) as Record<string, unknown>;
        setRawTheme(theme);
        setModules(parseShopModules(theme));
      }
      const { data: ls } = await supabase
        .from("listings")
        .select("id,title")
        .eq("seller_id", userId)
        .order("created_at", { ascending: false })
        .limit(50);
      setListings((ls ?? []) as MyListing[]);
      setLoading(false);
    })();
  }, [userId]);

  async function upload(kind: "avatar" | "banner", file: File) {
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Bitte ein Bild unter 5 MB wählen.");
      return;
    }
    setUploading(kind);
    try {
      const bucket = kind === "avatar" ? "avatars" : "shop-banners";
      const path = `${userId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
      const { error } = await supabase.storage.from(bucket).upload(path, file, { upsert: false });
      if (error) throw error;
      const { data: signed } = await supabase.storage.from(bucket).createSignedUrl(path, SIGNED_TTL);
      if (!signed?.signedUrl) throw new Error("Bild-URL konnte nicht erstellt werden.");
      if (kind === "avatar") setAvatarUrl(signed.signedUrl);
      else setBannerUrl(signed.signedUrl);
      toast.success(kind === "avatar" ? "Profilbild geladen." : "Banner geladen.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload fehlgeschlagen");
    } finally {
      setUploading(null);
    }
  }

  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= sections.length) return;
    const arr = [...sections];
    [arr[i], arr[j]] = [arr[j], arr[i]];
    setSections(arr);
  }

  async function save() {
    setSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({
          bio: bio.trim() || null,
          avatar_url: avatarUrl,
          banner_url: bannerUrl,
          shop_sections: sections,
          highlight_listing_id: highlight || null,
          shop_theme: { ...rawTheme, shopModules: parseShopModules({ shopModules: modules }) },
        })
        .eq("id", userId);
      if (error) throw error;
      window.dispatchEvent(new CustomEvent("creahq:profile-updated", { detail: { avatar_url: avatarUrl } }));
      toast.success("Shop gespeichert.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Speichern fehlgeschlagen");
    } finally {
      setSaving(false);
    }
  }

  const initial = useMemo(() => (displayName || handle || "?").slice(0, 1).toUpperCase(), [displayName, handle]);

  if (loading) {
    return <div className="mt-6 h-56 animate-pulse rounded-3xl bg-brand-soft/50" />;
  }

  return (
    <section className="mt-6 space-y-5 rounded-3xl border border-border bg-card p-6 sm:p-8">
      <h2 className="inline-flex items-center gap-2 font-display text-2xl font-black text-brand-ink">
        <Store className="h-6 w-6" /> Shop gestalten
      </h2>
      <p className="-mt-2 text-sm text-muted-foreground">Banner, Profilbild, Bio und Reihenfolge deiner Abschnitte.</p>
      <div className="rounded-2xl border border-brand/20 bg-brand-soft/40 p-4 text-sm leading-relaxed text-brand-ink">
        <p className="font-bold">So ist dein Shop aufgebaut</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Der obere Shop-Bereich bleibt immer einheitlich und sicher.</li>
          <li>Dein Pro-Design beginnt unterhalb deines Shop-Kopfs.</li>
          <li>Module wie Highlight-Produkte kannst du auch mit eigenem CSS verwenden.</li>
        </ul>
      </div>

      {/* Vorschau */}
      <div className="overflow-hidden rounded-3xl border border-border">
        <div className="relative h-28 bg-gradient-to-br from-brand-soft via-brand/20 to-amber-100/60 sm:h-36">
          {bannerUrl && <img src={bannerUrl} alt="" className="h-full w-full object-cover" />}
        </div>
        <div className="flex items-end gap-4 bg-card p-4">
          <div className="-mt-12 grid h-20 w-20 place-items-center overflow-hidden rounded-3xl border-4 border-card bg-gradient-to-br from-brand to-brand-ink text-2xl font-black text-primary-foreground">
            {avatarUrl ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" /> : initial}
          </div>
          <div className="min-w-0">
            <p className="font-display text-lg font-black text-brand-ink">{displayName || "Dein Shop"}</p>
            <p className="text-xs text-muted-foreground">@{handle ?? "handle"}</p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => avatarInput.current?.click()}
          disabled={uploading !== null}
          className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand/40 bg-brand-soft/40 px-4 text-sm font-bold text-brand-ink hover:border-brand"
        >
          {uploading === "avatar" ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5 text-brand" />}
          Profilbild wählen
        </button>
        <input
          ref={avatarInput}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload("avatar", f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => bannerInput.current?.click()}
          disabled={uploading !== null}
          className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand/40 bg-brand-soft/40 px-4 text-sm font-bold text-brand-ink hover:border-brand"
        >
          {uploading === "banner" ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5 text-brand" />}
          Banner wählen
        </button>
        <input
          ref={bannerInput}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload("banner", f);
            e.target.value = "";
          }}
        />
      </div>

      <label className="block text-xs font-bold uppercase tracking-widest text-muted-foreground">
        Bio
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          rows={4}
          maxLength={600}
          placeholder="Erzähl kurz, was dein Shop macht …"
          className="mt-1.5 w-full rounded-2xl border border-border bg-background px-4 py-3 text-sm text-brand-ink focus:border-brand focus:outline-none"
        />
      </label>

      <label className="block text-xs font-bold uppercase tracking-widest text-muted-foreground">
        Highlight-Produkt
        <select
          value={highlight}
          onChange={(e) => setHighlight(e.target.value)}
          className="mt-1.5 min-h-12 w-full rounded-2xl border border-border bg-background px-4 text-sm font-semibold text-brand-ink focus:border-brand focus:outline-none"
        >
          <option value="">— kein Highlight —</option>
          {listings.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </select>
      </label>

      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">Reihenfolge der Abschnitte</p>
        <ul className="space-y-2">
          {sections.map((s, i) => (
            <li key={s} className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-4 py-3">
              <span className="text-sm font-bold text-brand-ink">{SECTION_LABEL[s]}</span>
              <span className="flex gap-1">
                <button
                  type="button"
                  aria-label="nach oben"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  className="grid h-11 w-11 place-items-center rounded-xl bg-card disabled:opacity-30"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="nach unten"
                  onClick={() => move(i, 1)}
                  disabled={i === sections.length - 1}
                  className="grid h-11 w-11 place-items-center rounded-xl bg-card disabled:opacity-30"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3 rounded-3xl border border-border bg-surface/60 p-4">
        <div>
          <p className="text-sm font-bold text-brand-ink">Module in deiner Shop-Fläche</p>
          <p className="text-xs text-muted-foreground">Module erscheinen unterhalb des Shop-Kopfs und nutzen stabile Klassen für eigenes CSS.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {SHOP_MODULE_TYPES.map((entry) => (
            <button
              key={entry.type}
              type="button"
              onClick={() => setModules((current) => [...current, {
                id: `modul-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                type: entry.type as ShopModuleType,
                title: entry.label,
                text: "",
                imageUrl: "",
                linkUrl: "",
                listingId: "",
                hidden: false,
              }])}
              className="inline-flex min-h-9 items-center rounded-full border border-brand/40 bg-card px-3 text-xs font-bold text-brand-ink hover:border-brand"
            >
              + {entry.label}
            </button>
          ))}
        </div>
        {modules.length === 0 ? (
          <p className="text-xs text-muted-foreground">Noch keine Module angelegt.</p>
        ) : (
          <ul className="space-y-3">
            {modules.map((module, index) => {
              const meta = SHOP_MODULE_TYPES.find((entry) => entry.type === module.type);
              const update = (patch: Partial<ShopModule>) => setModules((current) =>
                current.map((item) => (item.id === module.id ? { ...item, ...patch } : item)),
              );
              return (
                <li key={module.id} className="space-y-3 rounded-2xl border border-border bg-card p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-brand-ink">{meta?.label ?? module.type}</span>
                    <div className="flex gap-1">
                      <button type="button" aria-label="Modul nach oben" disabled={index === 0} onClick={() => setModules((current) => { const next = [...current]; [next[index - 1], next[index]] = [next[index]!, next[index - 1]!]; return next; })} className="grid h-9 w-9 place-items-center rounded-lg border border-border disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                      <button type="button" aria-label="Modul nach unten" disabled={index === modules.length - 1} onClick={() => setModules((current) => { const next = [...current]; [next[index + 1], next[index]] = [next[index]!, next[index + 1]!]; return next; })} className="grid h-9 w-9 place-items-center rounded-lg border border-border disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                      <button type="button" aria-pressed={module.hidden} onClick={() => update({ hidden: !module.hidden })} className="inline-flex min-h-9 items-center rounded-lg border border-border px-2 text-[11px] font-bold text-brand-ink">{module.hidden ? "Einblenden" : "Ausblenden"}</button>
                      <button type="button" aria-label="Modul löschen" onClick={() => setModules((current) => current.filter((item) => item.id !== module.id))} className="grid h-9 w-9 place-items-center rounded-lg border border-border text-red-600"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </div>
                  {meta && <p className="text-[11px] text-muted-foreground">{meta.hint}</p>}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="text-[11px] font-bold text-muted-foreground">{module.type === "cta" ? "Button-Text" : "Titel / Überschrift"}
                      <input value={module.title} maxLength={120} onChange={(e) => update({ title: e.target.value })} className="mt-1 min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-brand-ink" />
                    </label>
                    {module.type === "highlight" && (
                      <label className="text-[11px] font-bold text-muted-foreground">Produkt
                        <select value={module.listingId} onChange={(e) => update({ listingId: e.target.value })} className="mt-1 min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-semibold text-brand-ink">
                          <option value="">— Shop-Highlight verwenden —</option>
                          {listings.map((l) => (
                            <option key={l.id} value={l.id}>{l.title}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    {module.type === "image" && (
                      <label className="text-[11px] font-bold text-muted-foreground">Bild-URL (https://)
                        <input value={module.imageUrl} maxLength={2048} onChange={(e) => update({ imageUrl: e.target.value })} className="mt-1 min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-brand-ink" />
                      </label>
                    )}
                    {(module.type === "cta" || module.type === "social" || module.type === "image") && (
                      <label className="text-[11px] font-bold text-muted-foreground">Link (https://… oder /pfad)
                        <input value={module.linkUrl} maxLength={2048} onChange={(e) => update({ linkUrl: e.target.value })} placeholder={module.type === "social" ? "https://…" : "/browse oder https://…"} className="mt-1 min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-brand-ink" />
                      </label>
                    )}
                  </div>
                  <label className="block text-[11px] font-bold text-muted-foreground">
                    Text
                    <textarea value={module.text} rows={3} maxLength={1200} onChange={(e) => update({ text: e.target.value })} placeholder={module.type === "faq" ? "Frage 1: Antwort …" : "Optionaler Text"} className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-brand-ink" />
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-primary-foreground brand-glow disabled:opacity-60"
        >
          <Check className="h-4 w-4" /> {saving ? "Speichere …" : "Shop speichern"}
        </button>
        {handle && (
          <a
            href={`/shop/${handle}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-12 items-center rounded-full border border-border px-6 text-sm font-bold text-brand-ink hover:bg-brand-soft/60"
          >
            So sieht mein Shop aus ↗
          </a>
        )}
      </div>
    </section>
  );
}

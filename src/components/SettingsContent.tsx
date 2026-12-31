import { Button } from "@/components/ui/button";
import { createFileRoute, Link } from "@tanstack/react-router";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, ExternalLink, Palette } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { ShopEditor } from "@/components/ShopEditor";
const ShopDesignEditor = lazy(() => import("@/components/ShopDesignEditor").then((m) => ({ default: m.ShopDesignEditor })));
import { canUseReservedSystemNames, isReservedSystemName, RESERVED_SYSTEM_NAME_ERROR } from "@/lib/security-rules";
import { updateProfileIdentity } from "@/lib/profile.functions";
import { useAuth } from "@/hooks/useAuth";

const HANDLE_RE = /^[a-z0-9_-]{3,30}$/;

export function SettingsContent({ section = "profile" }: { section?: "profile" | "shop" | "studio" }) {
  const { roles, loading: authLoading } = useAuth();
  const canUseReservedNames = canUseReservedSystemNames(roles);
  const qc = useQueryClient();
  const [userId, setUserId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [shopImprint, setShopImprint] = useState("");
  const [originalHandle, setOriginalHandle] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingImprint, setSavingImprint] = useState(false);
  const [imprintSaved, setImprintSaved] = useState(false);
  const [editingImprint, setEditingImprint] = useState(false);
  const [error, setError] = useState("");
  const [handleStatus, setHandleStatus] = useState<"idle" | "checking" | "free" | "taken" | "invalid" | "reserved">("idle");
  const [suggestions, setSuggestions] = useState<string[]>([]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const { data: u } = await supabase.auth.getUser();
        if (!u.user) return;
        setUserId(u.user.id);
        const { data, error: profileError } = await supabase
          .from("profiles")
          .select("display_name,handle")
          .eq("id", u.user.id)
          .maybeSingle();
        if (profileError) throw profileError;
        setDisplayName(data?.display_name ?? "");
        setHandle(data?.handle ?? "");
        setOriginalHandle(data?.handle ?? "");
        if (section === "shop") {
          const { data: imprint, error: imprintError } = await supabase
            .from("profiles")
            .select("shop_imprint")
            .eq("id", u.user.id)
            .maybeSingle();
          if (imprintError && imprintError.code !== "42703") {
            console.warn("Shop imprint could not be loaded.", imprintError);
          }
          const currentImprint = imprint?.shop_imprint ?? "";
          setShopImprint(currentImprint);
          setImprintSaved(!!currentImprint.trim());
        }
      } catch (loadError) {
        console.warn("Profile settings could not be loaded.", loadError);
        setError("Deine Shop-Einstellungen konnten nicht geladen werden.");
      } finally {
        setLoading(false);
      }
    })();
  }, [section]);

  const checkHandle = useCallback(
    async (value: string) => {
      const clean = value.trim().toLowerCase();
      if (!clean) {
        setHandleStatus("idle");
        return;
      }
      if (authLoading) {
        setHandleStatus("checking");
        return;
      }
      if (isReservedSystemName(clean) && !canUseReservedNames) {
        setHandleStatus("reserved");
        return;
      }
      if (!HANDLE_RE.test(clean)) {
        setHandleStatus("invalid");
        return;
      }
      if (clean === originalHandle) {
        setHandleStatus("free");
        return;
      }
      setHandleStatus("checking");
      const { data } = await supabase
        .from("profiles")
        .select("id")
        .eq("handle", clean)
        .maybeSingle();
      setHandleStatus(data ? "taken" : "free");
    },
    [originalHandle, authLoading, canUseReservedNames]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void checkHandle(handle);
    }, 350);
    return () => clearTimeout(t);
  }, [handle, checkHandle]);

  async function loadSuggestions(base: string) {
    const root =
      base
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 12) || "crea";

    const candidates = [
      root,
      `${root}_shop`,
      `${root}_hq`,
      `${root}${Math.floor(10 + Math.random() * 89)}`,
      `crea_${root}`.slice(0, 30),
      `${root}_art`,
    ].filter((h) => HANDLE_RE.test(h) && !isReservedSystemName(h));

    const unique = Array.from(new Set(candidates));
    const free: string[] = [];

    for (const h of unique) {
      if (free.length >= 5) break;
      if (h === originalHandle) {
        free.push(h);
        continue;
      }
      const { data } = await supabase.from("profiles").select("id").eq("handle", h).maybeSingle();
      if (!data) free.push(h);
    }
    setSuggestions(free);
  }

  useEffect(() => {
    const t = setTimeout(() => {
      void loadSuggestions(displayName || handle);
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayName]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const cleanHandle = handle.trim().toLowerCase();
    if (!canUseReservedNames && (isReservedSystemName(displayName) || isReservedSystemName(cleanHandle))) {
      return setError(RESERVED_SYSTEM_NAME_ERROR);
    }
    if (!displayName.trim()) return setError("Anzeigename darf nicht leer sein.");
    if (!HANDLE_RE.test(cleanHandle)) return setError("Handle: 3–30 Zeichen, nur a–z, 0–9 und _");
    if (handleStatus === "taken") return setError("Dieser Handle ist schon vergeben.");
    setError("");
    setSaving(true);
    try {
      if (!userId) throw new Error("Nicht eingeloggt");

      if (cleanHandle !== originalHandle) {
        const { data: exists } = await supabase
          .from("profiles")
          .select("id")
          .eq("handle", cleanHandle)
          .maybeSingle();
        if (exists) throw new Error("Dieser Handle ist schon vergeben.");
      }

      await updateProfileIdentity({
        data: {
          displayName: displayName.trim(),
          handle: cleanHandle,
          ...(section === "shop" ? { shopImprint } : {}),
        },
      });

      await supabase.auth.updateUser({ data: { display_name: displayName.trim() } });

      setHandle(cleanHandle);
      setOriginalHandle(cleanHandle);

      await qc.invalidateQueries({ queryKey: ["profile"] });
      window.dispatchEvent(
        new CustomEvent("creahq:profile-updated", {
          detail: { display_name: displayName.trim(), handle: cleanHandle },
        })
      );

      toast.success("Gespeichert!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler beim Speichern");
    } finally {
      setSaving(false);
    }
  }

  async function saveShopImprint() {
    if (!userId || savingImprint) return;
    if (shopImprint.length > 2000) {
      setError("Die rechtlichen Angaben dürfen höchstens 2.000 Zeichen enthalten.");
      return;
    }
    setSavingImprint(true);
    setError("");
    try {
      const { error: saveError } = await supabase
        .from("profiles")
        .update({ shop_imprint: shopImprint.trim() || null })
        .eq("id", userId);
      if (saveError) {
        if (saveError.code === "42703") {
          throw new Error("Die Datenbankmigration für das Shop-Impressum fehlt noch. Bitte aktualisiere die Datenbank.");
        }
        throw new Error("Das Shop-Impressum konnte nicht gespeichert werden.");
      }
      await qc.invalidateQueries({ queryKey: ["profile"] });
      setImprintSaved(true);
      setEditingImprint(false);
      toast.success("Shop-Impressum gespeichert.");
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : "Das Shop-Impressum konnte nicht gespeichert werden.";
      setError(message);
      toast.error(message);
    } finally {
      setSavingImprint(false);
    }
  }

  const statusText =
    handleStatus === "checking"
      ? "Prüfe …"
      : handleStatus === "free"
        ? "Verfügbar"
        : handleStatus === "taken"
          ? "Bereits vergeben"
          : handleStatus === "invalid"
            ? "Ungültig (3–30, nur a–z 0–9 _)"
            : handleStatus === "reserved"
              ? RESERVED_SYSTEM_NAME_ERROR
            : "";
  const hasReservedName = !canUseReservedNames &&
    (isReservedSystemName(displayName) || isReservedSystemName(handle));

  return (
    <div className="w-full min-w-0">
      {loading ? (
        <p className="mt-8 text-sm text-muted-foreground">Lade …</p>
      ) : section === "profile" || section === "shop" ? (
        <form onSubmit={save} className="space-y-5">
          <div>
            <label htmlFor="display_name" className="mb-1.5 block text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Anzeigename
            </label>
            <input
              maxLength={100}
              id="display_name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="min-h-12 w-full rounded-full border border-border bg-background px-4 text-sm focus:border-brand focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="handle" className="mb-1.5 block text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Shop-Handle
            </label>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-muted-foreground">/shop/</span>
              <input
                id="handle"
                value={handle}
                onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))}
                className="min-w-0 min-h-12 flex-1 rounded-full border border-border bg-background px-4 font-mono text-sm focus:border-brand focus:outline-none"
              />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Dein Shop ist unter creahq.com/shop/{handle || "dein-name"} erreichbar.</p>
            {statusText && (
              <p
                className={`mt-1.5 text-xs font-semibold ${
                  handleStatus === "free"
                    ? "text-success"
                    : handleStatus === "taken" || handleStatus === "invalid" || handleStatus === "reserved"
                      ? "text-destructive"
                      : "text-muted-foreground"
                }`}
              >
                {statusText}
              </p>
            )}
          </div>

          {suggestions.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Noch freie Vorschläge
              </p>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((s) => (
                  <Button
                    key={s}
                    type="button"
                    onClick={() => setHandle(s)}
                    className="rounded-full border border-border bg-surface px-3 py-1.5 font-mono text-xs font-semibold text-brand-ink hover:border-brand hover:text-brand"
                  >
                    {s}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {section === "shop" && (
            <div>
              {imprintSaved && !editingImprint ? (
                <div className="flex min-h-10 items-center gap-2 text-sm text-muted-foreground">
                  <Check className="h-4 w-4 text-success" />
                  <span>Shop-Impressum hinterlegt</span>
                  <button type="button" onClick={() => setEditingImprint(true)} className="font-semibold text-brand underline underline-offset-2">Bearbeiten</button>
                </div>
              ) : (
                <>
                  <label htmlFor="shop_imprint" className="mb-1.5 block text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    Shop-Impressum &amp; Rechtliche Angaben (gem. § 5 DDG)
                  </label>
                  <textarea
                    id="shop_imprint"
                    value={shopImprint}
                    onChange={(event) => {
                      setShopImprint(event.target.value);
                      setImprintSaved(false);
                    }}
                    rows={4}
                    maxLength={2000}
                    placeholder="Vollständiger Name oder Firmenname, ladungsfähige Anschrift und E-Mail-Adresse"
                    className="w-full rounded-2xl border border-border bg-background p-3 text-sm focus:border-brand focus:outline-none"
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    Wird auf deiner Shop-Seite und unter deinen Produkten für Käufer verlinkt.
                  </p>
                  <Button
                    type="button"
                    onClick={() => void saveShopImprint()}
                    disabled={savingImprint || shopImprint.length > 2000}
                    className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground disabled:opacity-60"
                  >
                    <Check className="h-4 w-4" /> {savingImprint ? "Speichere …" : "Impressum speichern"}
                  </Button>
                </>
              )}
            </div>
          )}

          {(error || hasReservedName) && <p role="alert" className="text-xs font-semibold text-destructive">{hasReservedName ? RESERVED_SYSTEM_NAME_ERROR : error}</p>}

          <Button
            type="submit"
            disabled={saving || authLoading || handleStatus === "taken" || handleStatus === "invalid" || handleStatus === "reserved" || hasReservedName}
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-primary-foreground brand-glow disabled:opacity-60"
          >
            <Check className="h-4 w-4" /> {saving ? "Speichere …" : "Speichern"}
          </Button>
        </form>
      ) : null}

      {!loading && userId && section === "shop" && <ShopEditor userId={userId} />}
      {!loading && section === "shop" && (
        <Button asChild className="mt-5 min-h-12 w-full justify-between rounded-full">
          <Link to="/einstellungen" search={{ section: "studio" }}>
            <span className="inline-flex items-center gap-2"><Palette className="h-4 w-4" /> Shop-Studio (Design &amp; Code)</span>
            <ExternalLink className="h-4 w-4" />
          </Link>
        </Button>
      )}
      {!loading && userId && section === "studio" && (
        <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Lade Shop-Studio …</div>}>
          <ShopDesignEditor userId={userId} />
        </Suspense>
      )}
    </div>
  );
}
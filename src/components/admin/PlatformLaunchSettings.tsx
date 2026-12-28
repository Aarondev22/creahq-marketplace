import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Rocket } from "lucide-react";
import {
  fetchAdminPlatformSettings,
  saveLaunchNoticeEnabled,
} from "@/lib/platform-settings.functions";

/** Admin-Schalter: Vorab-Launch-Hinweis (Standard: aus). */
export function PlatformLaunchSettings() {
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAdminPlatformSettings()
      .then((settings) => {
        if (!active) return;
        setEnabled(Boolean(settings.launchNoticeEnabled));
      })
      .catch((error: unknown) => {
        if (active) toast.error(error instanceof Error ? error.message : "Einstellungen konnten nicht geladen werden.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function toggle() {
    if (saving || loading) return;
    setSaving(true);
    try {
      const result = await saveLaunchNoticeEnabled({ data: { enabled: !enabled } });
      setEnabled(result.enabled);
      toast.success(result.enabled ? "Verkaufsstart-Hinweis ist an." : "Verkaufsstart-Hinweis ist aus.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Einstellung konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="h-32 animate-pulse rounded-2xl bg-brand-soft/50" />;

  return (
    <section className="space-y-4 rounded-2xl border border-border p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
          <Rocket className="h-5 w-5" />
        </span>
        <div>
          <h3 className="font-bold text-brand-ink">Verkaufsstart-Hinweis</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Wenn aktiv, ersetzt der Kaufen-Button auf Produktseiten den Hinweis „Verkaufsstart in wenigen Tagen – jetzt Produkt hochladen“. Standard: aus.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={saving}
        aria-pressed={enabled}
        className={`inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-bold transition disabled:opacity-50 ${
          enabled ? "bg-gold/25 text-gold-foreground" : "border border-border bg-card text-brand-ink hover:border-brand"
        }`}
      >
        {saving ? "Speichere …" : enabled ? "Hinweis ist an · klicken zum Ausschalten" : "Hinweis ist aus · klicken zum Einschalten"}
      </button>
    </section>
  );
}

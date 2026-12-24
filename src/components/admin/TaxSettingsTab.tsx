import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import {
  PLATFORM_TAX_CONFIRM_PHRASE,
  fetchAdminPlatformSettings,
  savePlatformTaxMode,
} from "@/lib/platform-settings.functions";
import {
  PLATFORM_TAX_MODE_LABEL,
  splitGrossForTax,
  taxNotice,
  type PlatformTaxMode,
} from "@/lib/tax-rules";

export function TaxSettingsTab() {
  const [current, setCurrent] = useState<PlatformTaxMode | null>(null);
  const [target, setTarget] = useState<PlatformTaxMode>("kleinunternehmer");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAdminPlatformSettings()
      .then((settings) => {
        if (!active) return;
        setCurrent(settings.platformTaxMode);
        setTarget(settings.platformTaxMode);
      })
      .catch((error: unknown) => {
        if (active) toast.error(error instanceof Error ? error.message : "Steuerstatus konnte nicht geladen werden.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function save() {
    if (saving || target === current) return;
    setSaving(true);
    try {
      const result = await savePlatformTaxMode({ data: { mode: target, confirm } });
      setCurrent(result.mode);
      setConfirm("");
      toast.success(`Steuerstatus umgestellt: ${result.label}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Steuerstatus konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="h-32 animate-pulse rounded-2xl bg-brand-soft/50" />;
  }

  const changed = target !== current;
  const example = splitGrossForTax(499, target);

  return (
    <section className="space-y-4 rounded-2xl border border-border p-4">
      <div>
        <h3 className="font-bold text-brand-ink">Steuerstatus der Plattform</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Preise bleiben immer brutto (Pro kostet weiter 4,99 €). Der Status ändert nur den Hinweis und die MwSt.-Berechnung.
        </p>
      </div>

      {current && (
        <p className="rounded-xl bg-surface px-3 py-2 text-xs font-semibold text-brand-ink">
          Aktuell: {PLATFORM_TAX_MODE_LABEL[current]} · {taxNotice(current)}
        </p>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {(["kleinunternehmer", "regular"] as PlatformTaxMode[]).map((mode) => (
          <button
            key={mode}
            type="button"
            aria-pressed={target === mode}
            onClick={() => setTarget(mode)}
            className={`rounded-2xl border-2 p-3 text-left text-sm font-bold transition ${
              target === mode
                ? "border-brand bg-brand-soft/60 text-brand-ink"
                : "border-border bg-card text-brand-ink hover:border-brand/50"
            }`}
          >
            {PLATFORM_TAX_MODE_LABEL[mode]}
            <span className="mt-1 block text-xs font-normal text-muted-foreground">{taxNotice(mode)}</span>
          </button>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        Beispiel Pro-Abo 4,99 €: netto {(example.netCents / 100).toFixed(2)} €, MwSt. {(example.vatCents / 100).toFixed(2)} €.
        Das Gründungsjahr für die 25.000 €-Grenze stellst du in der Betreiber-Ansicht des Dashboards ein.
      </p>

      {changed && (
        <div className="space-y-2 rounded-2xl border border-gold/50 bg-gold/15 p-3 text-xs text-brand-ink">
          <p className="flex items-start gap-2 font-semibold">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            Du änderst den Steuerstatus für alle Hinweise auf der Plattform. Bitte vorher steuerlich prüfen.
          </p>
          <label className="block font-semibold">
            Zur Bestätigung „{PLATFORM_TAX_CONFIRM_PHRASE}“ eingeben
            <input
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              className="mt-1 min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-brand-ink"
              placeholder={PLATFORM_TAX_CONFIRM_PHRASE}
            />
          </label>
        </div>
      )}

      <button
        type="button"
        disabled={!changed || saving || confirm.trim() !== PLATFORM_TAX_CONFIRM_PHRASE}
        onClick={() => void save()}
        className="min-h-11 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground disabled:opacity-50"
      >
        {saving ? "Wird gespeichert …" : "Steuerstatus speichern"}
      </button>
    </section>
  );
}

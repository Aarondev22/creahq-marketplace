import { HardDrive } from "lucide-react";
import {
  STORAGE_ADDON_MAX_STEPS,
  STORAGE_ADDON_PRICE_CENTS_PER_STEP,
  STORAGE_ADDON_STEP_GB,
  getStorageAddonMonthlyCents,
  getStorageQuotaLabel,
  getEffectiveStorageQuotaBytes,
} from "@/lib/listing-limits";
import { PRO_MONTHLY_PRICE_CENTS, PRO_MONTHLY_PRICE_LABEL } from "@/lib/tax-rules";

function euro(cents: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);
}

/**
 * Schritt-Wähler für das Pro-Speicher-Add-on: 0, +20, +40, +60, +80 GB … bis +400 GB.
 * Nur für aktive Pro-Konten sichtbar; zeigt die transparente Monats-Summe.
 */
export function StorageAddonPicker({
  steps,
  onChange,
  disabled = false,
}: {
  steps: number;
  onChange: (steps: number) => void;
  disabled?: boolean;
}) {
  const safeSteps = Math.min(STORAGE_ADDON_MAX_STEPS, Math.max(0, Math.floor(Number(steps) || 0)));
  const addonCents = getStorageAddonMonthlyCents(safeSteps, true);
  const totalCents = PRO_MONTHLY_PRICE_CENTS + addonCents;
  const quotaBytes = getEffectiveStorageQuotaBytes(true, safeSteps);
  return (
    <section aria-label="Pro-Speicher-Add-on" className="rounded-2xl border border-border bg-surface/70 p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
          <HardDrive className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-base font-black text-brand-ink">Speicher-Add-on (nur Pro)</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            +{STORAGE_ADDON_STEP_GB} GB Speicher für {euro(STORAGE_ADDON_PRICE_CENTS_PER_STEP)}/Monat, in {STORAGE_ADDON_STEP_GB}-GB-Schritten wählbar.
            Die Zahlung läuft über Stripe. Ohne aktives Pro oder bei Nichtzahlung zählen Add-on-Schritte nicht.
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="text-xs font-bold text-brand-ink" htmlFor="storage-addon-steps">
          Zusatzspeicher
        </label>
        <select
          id="storage-addon-steps"
          value={safeSteps}
          disabled={disabled}
          onChange={(event) => onChange(Number(event.target.value))}
          className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm font-semibold text-brand-ink disabled:opacity-50"
        >
          {Array.from({ length: STORAGE_ADDON_MAX_STEPS + 1 }, (_, value) => (
            <option key={value} value={value}>
              {value === 0 ? "Kein Add-on" : `+${value * STORAGE_ADDON_STEP_GB} GB`}
            </option>
          ))}
        </select>
        <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand-ink">
          Kontingent: {getStorageQuotaLabel(true, safeSteps)}
        </span>
      </div>
      <p className="mt-3 text-sm font-semibold text-brand-ink">
        {PRO_MONTHLY_PRICE_LABEL} + {safeSteps} × {euro(STORAGE_ADDON_PRICE_CENTS_PER_STEP)} / Monat ={" "}
        <span className="text-brand">{euro(totalCents)} / Monat</span>
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {euro(PRO_MONTHLY_PRICE_CENTS)} Pro-Grundpreis plus {euro(addonCents)} Add-on. Kein Käuferschutz auf Pro oder Add-on.
        Gesamtkontingent: {(quotaBytes / (1024 * 1024 * 1024)).toLocaleString("de-DE")} GB.
      </p>
    </section>
  );
}

import type { LicenseType } from "@/lib/license-pricing";

const DEFAULT_STANDARD_TEXT = "Für private Projekte und die eigene Nutzung.";
const DEFAULT_COMMERCIAL_TEXT = "Für Kundenaufträge und gewerbliche Nutzung inklusive Aufpreis.";

export function LicenseSelector({
  licenseType,
  onChange,
  hasCommercialLicense,
  standardPriceCents,
  commercialPriceCents,
  standardText,
  commercialText,
  priceSuffix,
}: {
  licenseType: LicenseType;
  onChange: (type: LicenseType) => void;
  hasCommercialLicense: boolean;
  standardPriceCents: number;
  commercialPriceCents: number;
  standardText: string | null;
  commercialText: string | null;
  priceSuffix: string;
}) {
  if (!hasCommercialLicense) {
    if (!standardText) return null;
    return (
      <div className="mt-6 rounded-2xl border border-border bg-surface p-4 text-sm">
        <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
          Lizenz: Standard (Private Nutzung)
        </div>
        <p className="mt-1.5 whitespace-pre-line text-xs leading-5 text-foreground/80">
          {standardText}
        </p>
      </div>
    );
  }

  return (
    <fieldset className="mt-6">
      <legend className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
        Lizenz wählen
      </legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <label
          className={`flex cursor-pointer flex-col gap-1 rounded-2xl border-2 p-3 transition-colors ${
            licenseType === "standard"
              ? "border-brand bg-brand-soft/50"
              : "border-border bg-card hover:border-brand/40"
          }`}
        >
          <input
            type="radio"
            name="license-type"
            value="standard"
            checked={licenseType === "standard"}
            onChange={() => onChange("standard")}
            className="sr-only"
          />
          <span className="flex items-start justify-between gap-2">
            <span className="text-sm font-bold text-brand-ink">Standard (Private Nutzung)</span>
            <span className="shrink-0 text-sm font-black text-brand">
              {(standardPriceCents / 100).toFixed(2)} €{priceSuffix}
            </span>
          </span>
          <span className="whitespace-pre-line text-xs leading-4 text-muted-foreground">
            {standardText || DEFAULT_STANDARD_TEXT}
          </span>
        </label>
        <label
          className={`flex cursor-pointer flex-col gap-1 rounded-2xl border-2 p-3 transition-colors ${
            licenseType === "commercial"
              ? "border-brand bg-brand-soft/50"
              : "border-border bg-card hover:border-brand/40"
          }`}
        >
          <input
            type="radio"
            name="license-type"
            value="commercial"
            checked={licenseType === "commercial"}
            onChange={() => onChange("commercial")}
            className="sr-only"
          />
          <span className="flex items-start justify-between gap-2">
            <span className="text-sm font-bold text-brand-ink">
              Kommerziell (Gewerblich / Kundenprojekte)
            </span>
            <span className="shrink-0 text-sm font-black text-brand">
              {(commercialPriceCents / 100).toFixed(2)} €{priceSuffix}
            </span>
          </span>
          <span className="whitespace-pre-line text-xs leading-4 text-muted-foreground">
            {commercialText || DEFAULT_COMMERCIAL_TEXT}
          </span>
        </label>
      </div>
    </fieldset>
  );
}

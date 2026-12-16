import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type TipChoice = 0 | 200 | 500 | 1000 | "custom";

export function FreeTipDialog({
  open,
  onOpenChange,
  freeBusy,
  tipChoice,
  onTipChoiceChange,
  customTip,
  onCustomTipChange,
  tipError,
  onTipErrorClear,
  onContinue,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  freeBusy: boolean;
  tipChoice: TipChoice;
  onTipChoiceChange: (choice: TipChoice) => void;
  customTip: string;
  onCustomTipChange: (value: string) => void;
  tipError: string | null;
  onTipErrorClear: () => void;
  onContinue: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!freeBusy) onOpenChange(next); }}>
      <DialogContent className="max-w-lg rounded-3xl border-border bg-card p-6">
        <DialogHeader className="pr-10">
          <DialogTitle className="font-display text-2xl font-black text-brand-ink">
            Dieses Produkt ist kostenlos!
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
            Möchtest du den Creator mit einem freiwilligen Trinkgeld unterstützen? 80 % erhält der
            Creator, 20 % CreaHQ. Ohne Trinkgeld lädst du sofort kostenlos herunter.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Trinkgeld wählen">
          {([
            { value: 0, label: "0 € Kostenlos mitnehmen" },
            { value: 200, label: "2 €" },
            { value: 500, label: "5 €" },
            { value: 1000, label: "10 €" },
            { value: "custom", label: "Eigener Betrag" },
          ] as const).map((option) => (
            <button
              key={String(option.value)}
              type="button"
              aria-pressed={tipChoice === option.value}
              onClick={() => {
                onTipChoiceChange(option.value);
                onTipErrorClear();
              }}
              className={`min-h-11 rounded-xl border px-3 text-xs font-bold transition-colors ${
                tipChoice === option.value
                  ? "border-brand bg-brand text-primary-foreground"
                  : "border-border bg-background text-brand-ink hover:border-brand/50"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        {tipChoice === "custom" && (
          <div>
            <label htmlFor="freebie-tip" className="mb-1 block text-xs font-bold text-brand-ink">
              Eigener Betrag in Euro
            </label>
            <div className="relative">
              <input
                id="freebie-tip"
                type="text"
                inputMode="decimal"
                autoFocus
                value={customTip}
                onChange={(event) => {
                  onCustomTipChange(event.target.value);
                  onTipErrorClear();
                }}
                placeholder="Mindestens 2,00"
                className="min-h-11 w-full rounded-xl border border-border bg-background px-3 pr-8 text-sm font-semibold text-brand-ink focus:border-brand focus:outline-none"
              />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                €
              </span>
            </div>
          </div>
        )}
        {tipError && (
          <p role="alert" className="text-xs font-semibold text-destructive">{tipError}</p>
        )}
        <button
          type="button"
          onClick={onContinue}
          disabled={freeBusy}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-primary-foreground brand-glow transition-transform hover:scale-[1.01] disabled:opacity-60"
        >
          {freeBusy ? "Wird vorbereitet …" : "Weiter zum Download"}
        </button>
      </DialogContent>
    </Dialog>
  );
}

import { FileText } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function SellerLegalNotice({ imprint }: { imprint: string | null | undefined }) {
  const legalText = imprint?.trim();

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-brand-soft hover:text-brand-ink"
        >
          <FileText className="h-3.5 w-3.5" />
          Rechtliche Angaben des Verkäufers
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto rounded-3xl border-border bg-card sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold text-brand-ink">
            Rechtliche Angaben des Verkäufers
          </DialogTitle>
          <DialogDescription>
            Anbieterinformationen zu diesem Shop.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-2xl border border-border bg-surface px-4 py-4 text-sm leading-7 text-brand-ink">
          {legalText ? (
            <p className="whitespace-pre-wrap break-words">{legalText}</p>
          ) : (
            <p className="text-muted-foreground">Keine zusätzlichen rechtlichen Angaben hinterlegt.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

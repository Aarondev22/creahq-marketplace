import { useState } from "react";
import { Check, Copy, Instagram, MessageCircle, Send, Share2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type ShareTarget = {
  kind: "product" | "shop";
  title: string;
  imageUrl?: string | null;
  path: string;
  shareText?: string;
};

/** Hochwertige Teilen-Ansicht für Produkte und Shops. */
export function ShareDialog({
  target,
  open,
  onOpenChange,
}: {
  target: ShareTarget | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);
  if (!target) return null;
  const link = typeof window !== "undefined" ? `${window.location.origin}${target.path}` : target.path;
  const heading = target.kind === "shop" ? "Shop teilen" : "Produkt teilen";
  const shareText = target.shareText ?? `Schau dir ${target.title} auf CreaHQ an:`;
  const canWebShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function copyLink(message = "Link kopiert.") {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast.success(message);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Link konnte nicht kopiert werden.");
    }
  }

  async function webShare() {
    try {
      await navigator.share({ title: target!.title, text: shareText, url: link });
    } catch { /* abgebrochen */ }
  }

  function share(url: string) {
    window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto rounded-3xl border-border bg-card p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-black text-brand-ink">{heading}</DialogTitle>
        </DialogHeader>
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-brand-soft">
            {target.imageUrl ? (
              <img src={target.imageUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="grid h-full w-full place-items-center text-brand"><Share2 className="h-5 w-5" /></span>
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-brand-ink">{target.title}</p>
            <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">{link}</p>
          </div>
        </div>
        {canWebShare && (
          <button
            type="button"
            onClick={() => void webShare()}
            className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground"
          >
            <Share2 className="h-4 w-4" /> Teilen über Gerät
          </button>
        )}
        <button
          type="button"
          onClick={() => void copyLink()}
          className={`${canWebShare ? "mt-2" : "mt-4"} inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-border bg-surface px-5 text-sm font-bold text-brand-ink hover:border-brand`}
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? "Link kopiert" : "Link kopieren"}
        </button>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => share(`https://wa.me/?text=${encodeURIComponent(`${shareText} ${link}`)}`)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-surface px-3 text-xs font-bold text-brand-ink hover:border-brand"
          >
            <MessageCircle className="h-4 w-4" /> WhatsApp
          </button>
          <button
            type="button"
            onClick={() => share(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText)}`)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-surface px-3 text-xs font-bold text-brand-ink hover:border-brand"
          >
            <Send className="h-4 w-4" /> Telegram
          </button>
          <button
            type="button"
            onClick={() => share(`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(link)}`)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-surface px-3 text-xs font-bold text-brand-ink hover:border-brand"
          >
            <Share2 className="h-4 w-4" /> X
          </button>
          <button
            type="button"
            onClick={() => void copyLink("Link kopiert – füge ihn in deine Bio ein.")}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-surface px-3 text-xs font-bold text-brand-ink hover:border-brand"
          >
            <Instagram className="h-4 w-4" /> Instagram / TikTok-Bio
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

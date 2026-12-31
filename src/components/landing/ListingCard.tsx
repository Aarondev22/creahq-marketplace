import { Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import { Download } from "lucide-react";
import type { ListingCard as TListing } from "@/lib/listings.functions";
import { paymentClarity } from "@/lib/payment-clarity";

export function ListingCard({ l }: { l: TListing }) {
  const clarity = paymentClarity(l.price_model, l.billing_interval, l.sale_type);
  return (
    <motion.div whileHover={{ y: -4 }} className="w-full shrink-0 snap-start sm:w-64 lg:w-72">
      <Link to="/listing/$id" params={{ id: l.id }} className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-border/80 bg-card/95 shadow-[0_12px_32px_-28px_color-mix(in_oklab,var(--brand-ink)_45%,transparent)] transition-shadow hover:shadow-lg">
        <div className="aspect-[4/3] bg-gradient-to-br from-brand-soft via-card to-surface-warm">
          {l.cover_url && <img src={l.cover_url} alt={l.title} className="h-full w-full object-cover" loading="lazy" />}
        </div>
        <div className="flex flex-1 flex-col p-4">
          <span className="min-h-4 truncate text-xs font-bold uppercase tracking-widest text-brand">{l.category ?? "\u00a0"}</span>
          <h3 className="mt-1 min-h-12 line-clamp-2 font-display text-base font-bold text-brand-ink sm:text-lg">{l.title}</h3>
          <div className="mt-auto pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-lg bg-brand/10 px-2.5 py-1 text-sm font-bold text-brand">{clarity.pricePrefix}{(l.price_cents / 100).toFixed(2)} €{clarity.priceSuffix}</span>
              {l.file_badge && (
                <span className="rounded-lg border border-border bg-surface px-2 py-1 text-xs font-bold text-muted-foreground">{l.file_badge}</span>
              )}
              <span className="shrink-0 text-xs text-muted-foreground">{l.kind === "digital" ? "Digital" : "Physisch"}</span>
            </div>
            <div className="mt-1.5 flex min-h-5 items-center">
              {typeof l.download_count === "number" && l.download_count > 0 && (
                <p className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                  <Download className="h-3 w-3" /> {l.download_count} Downloads
                </p>
              )}
            </div>
            <p className="mt-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">{clarity.badge}</p>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}

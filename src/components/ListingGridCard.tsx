import { Link } from "@tanstack/react-router";
import { Download } from "lucide-react";
import type { ListingCard } from "@/lib/listings.functions";
import { paymentClarity } from "@/lib/payment-clarity";
import { BOOST_LABEL } from "@/lib/boost-rules";

export function ListingGridCard({ listing, showKind = true }: { listing: ListingCard; showKind?: boolean }) {
  const isDigital = listing.kind === "digital";
  const clarity = paymentClarity(listing.price_model, listing.billing_interval, listing.sale_type);
  return (
    <Link
      to="/listing/$id"
      params={{ id: listing.id }}
      className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border/80 bg-card/95 shadow-[0_12px_32px_-28px_color-mix(in_oklab,var(--brand-ink)_45%,transparent)] transition-all duration-300 hover:-translate-y-1 hover:border-brand/40 hover:shadow-lg"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-gradient-to-br from-brand-soft via-card to-surface-warm">
        {listing.cover_url ? (
          <img
            src={listing.cover_url}
            alt={listing.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : null}
        {listing.spotlight && (
          <span className="absolute right-3 top-3 rounded-lg bg-brand px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-primary-foreground shadow">
            Pro Spotlight
          </span>
        )}
        <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
          {listing.boosted && (
            <span className="rounded-lg bg-brand px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-primary-foreground shadow">
              {BOOST_LABEL}
            </span>
          )}
          {showKind && (
            <span className="rounded-lg bg-card/90 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-brand-ink backdrop-blur">
              {isDigital ? "Digital" : "Physisch"}
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <span className="min-h-4 truncate text-xs font-bold uppercase tracking-widest text-brand">{listing.category ?? "\u00a0"}</span>
        <h3 className="mt-0.5 min-h-[2.5rem] line-clamp-2 font-display text-sm font-bold leading-snug text-brand-ink">
          {listing.title}
        </h3>
        <div className="mt-1 flex min-h-5 items-center">
          {typeof listing.download_count === "number" && listing.download_count > 0 && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
              <Download className="h-3 w-3" /> {listing.download_count} Downloads
            </span>
          )}
        </div>
        <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
          <span className="inline-block rounded-lg bg-brand/10 px-3 py-1 text-xs font-extrabold text-brand transition-colors group-hover:bg-brand group-hover:text-primary-foreground">
            {clarity.pricePrefix}{(listing.price_cents / 100).toFixed(2)} €{clarity.priceSuffix}
          </span>
          {listing.file_badge && (
            <span className="inline-block rounded-lg border border-border bg-surface px-2 py-1 text-xs font-bold text-muted-foreground">
              {listing.file_badge}
            </span>
          )}
          <span className="inline-block rounded-lg border border-border bg-surface px-2 py-1 text-xs font-bold text-muted-foreground">
            {clarity.badge}
          </span>
        </span>
      </div>
    </Link>
  );
}

export function ListingCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="aspect-[4/3] animate-pulse bg-brand-soft/50" />
      <div className="space-y-2 p-4">
        <div className="h-2.5 w-16 animate-pulse rounded-full bg-brand-soft" />
        <div className="h-3.5 w-full animate-pulse rounded-full bg-muted" />
        <div className="h-3.5 w-2/3 animate-pulse rounded-full bg-muted" />
        <div className="h-6 w-20 animate-pulse rounded-full bg-brand-soft" />
      </div>
    </div>
  );
}

export function ListingGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <ListingCardSkeleton key={i} />
      ))}
    </div>
  );
}

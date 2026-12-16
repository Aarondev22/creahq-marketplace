import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { fetchRelatedListings, type ListingCard } from "@/lib/listings.functions";

export function RelatedRails({
  id,
  sellerId,
  category,
  sellerName,
  sellerHandle,
}: {
  id: string;
  sellerId: string;
  category: string | null;
  sellerName: string;
  sellerHandle?: string | null;
}) {
  const [similarVisible, setSimilarVisible] = useState(4);
  useEffect(() => setSimilarVisible(4), [id]);
  const { data } = useQuery({
    queryKey: ["related", id],
    queryFn: () => fetchRelatedListings({ data: { id, sellerId, category } }),
  });

  return (
    <div className="space-y-12 pt-4 lg:col-span-2">
      <Rail
        title={`Sachen vom Shop · ${sellerName}`}
        subtitle="Weitere Produkte von diesem Creator."
        items={data?.fromShop.slice(0, 4) ?? []}
        empty={`${sellerName} hat aktuell keine weiteren Produkte online.`}
        viewAll={
          sellerHandle || (data?.fromShop.length ?? 0) > 4
            ? {
                to: "/shop/$handle" as const,
                params: { handle: sellerHandle ?? sellerId },
                label: "Alle Produkte des Shops ansehen",
              }
            : null
        }
      />
      <Rail
        title="Ähnliche Produkte"
        subtitle="Passt vielleicht auch — kuratiert aus CreaHQ."
        items={data?.similar.slice(0, similarVisible) ?? []}
        empty="Noch nichts Ähnliches auf CreaHQ. Schau später nochmal rein."
        viewAll={{ to: "/browse" as const, params: undefined, label: "Alle ähnlichen Produkte ansehen →" }}
        canLoadMore={(data?.similar.length ?? 0) > similarVisible}
        onLoadMore={() => setSimilarVisible((count) => count + 4)}
      />
    </div>
  );
}

function Rail({
  title,
  subtitle,
  items,
  empty,
  viewAll,
  canLoadMore = false,
  onLoadMore,
}: {
  title: string;
  subtitle: string;
  items: ListingCard[];
  empty: string;
  viewAll:
    | { to: "/browse"; params: undefined; label: string }
    | { to: "/shop/$handle"; params: { handle: string }; label: string }
    | null;
  canLoadMore?: boolean;
  onLoadMore?: () => void;
}) {
  return (
    <section>
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-black text-brand-ink">{title}</h2>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {viewAll &&
          (viewAll.to === "/browse" ? (
            <Link
              to="/browse"
              search={{ q: "", kind: "" as const, cat: "", min: "", max: "", sort: "new" as const }}
              className="text-xs font-semibold text-brand hover:underline"
            >
              {viewAll.label}
            </Link>
          ) : (
            <Link
              to="/shop/$handle"
              params={viewAll.params}
              className="inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-xs font-bold text-primary-foreground hover:opacity-90"
            >
              {viewAll.label}
            </Link>
          ))}
      </div>
      {items.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-brand/25 bg-card/55 p-8 text-center text-sm text-muted-foreground">
          {empty}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((item) => (
            <Link
              key={item.id}
              to="/listing/$id"
              params={{ id: item.id }}
              className="group overflow-hidden rounded-2xl border border-border/80 bg-card/95 transition-all hover:-translate-y-1 hover:border-brand/50 hover:shadow-lg"
            >
              <div className="flex aspect-square items-center justify-center bg-gradient-to-br from-brand-soft/60 via-transparent to-amber-100/40 text-4xl">
                {item.cover_url && (
                  <img src={item.cover_url} alt={item.title} className="h-full w-full object-cover" />
                )}
              </div>
              <div className="p-3">
                <div className="text-xs font-bold uppercase tracking-widest text-brand/70">
                  {item.category ?? (item.kind === "digital" ? "Digital" : "Physisch")}
                </div>
                <div className="mt-0.5 truncate text-sm font-semibold text-brand-ink group-hover:text-brand">
                  {item.title}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {(item.price_cents / 100).toFixed(2)} €
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
      {canLoadMore && onLoadMore && (
        <button
          type="button"
          onClick={onLoadMore}
          className="mt-4 min-h-11 rounded-full border border-brand px-5 text-sm font-bold text-brand hover:bg-brand-soft"
        >
          Mehr ähnliche Produkte laden
        </button>
      )}
    </section>
  );
}

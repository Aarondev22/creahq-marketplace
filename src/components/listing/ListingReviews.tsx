import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Star } from "lucide-react";
import { fetchListingReviews, summarize } from "@/lib/reviews";

export function ListingReviews({ listingId }: { listingId: string }) {
  const { data: reviews = [] } = useQuery({
    queryKey: ["reviews", listingId],
    queryFn: () => fetchListingReviews(listingId),
  });
  const sum = summarize(reviews);
  return (
    <div className="mt-2">
      <div className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
        <Star className="h-3 w-3 fill-current" />
        {sum.count
          ? `${sum.avg.toFixed(1).replace(".", ",")} · ${sum.count} Bewertung${sum.count === 1 ? "" : "en"}`
          : "noch keine Bewertungen"}
      </div>
      {reviews.length > 0 && (
        <ul className="mt-3 grid gap-2">
          {reviews.slice(0, 3).map((review) => (
            <li key={review.id} className="rounded-2xl bg-surface px-4 py-2.5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {review.reviewer_avatar ? (
                    <img
                      src={review.reviewer_avatar}
                      alt=""
                      className="h-6 w-6 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-soft text-[10px] font-bold text-brand">
                      {(review.reviewer_name || "K").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className="truncate text-xs font-bold text-brand-ink">
                    {review.reviewer_name || "Käufer"}
                  </span>
                  {review.verified_purchase && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      <BadgeCheck className="h-3 w-3" /> Verifizierter Kauf
                    </span>
                  )}
                </div>
                <div
                  className="flex items-center text-amber-500"
                  aria-label={`${review.rating} von 5 Sternen`}
                >
                  {Array.from({ length: 5 }, (_, index) => (
                    <Star
                      key={index}
                      className={`h-3.5 w-3.5 ${index < review.rating ? "fill-current" : "text-muted-foreground/40"}`}
                    />
                  ))}
                </div>
              </div>
              {review.body && <p className="mt-1.5 text-foreground/80">{review.body}</p>}
              {review.images.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {review.images.map((src, index) => (
                    <a
                      key={`${src}-${index}`}
                      href={src}
                      target="_blank"
                      rel="noreferrer"
                      className="h-16 w-16 overflow-hidden rounded-xl border border-border bg-card"
                      aria-label={`Bewertungsbild ${index + 1} öffnen`}
                    >
                      <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
                    </a>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

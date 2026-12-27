import { ArrowRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { ListingCard as TListing } from "@/lib/listings.functions";
import { ListingCard } from "./ListingCard";
import { useI18n } from "@/lib/i18n";

type Props = {
  title: string;
  subtitle: string;
  items?: TListing[];
  /** Category slug — the whole title becomes a link to /kategorie/<slug>. */
  slug?: string;
};

export function DiscoverRail({ title, subtitle, items, slug }: Props) {
  const { t } = useI18n();
  if (!items?.length) return null;

  const Header = (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 break-words font-display text-3xl font-black leading-[1.18] pb-1 text-brand-ink transition-colors group-hover/rail:text-brand sm:text-4xl">
          {t(title)}
        </h2>
        {slug && <ArrowRight className="h-4 w-4 shrink-0 text-brand opacity-0 transition-all group-hover/rail:translate-x-1 group-hover/rail:opacity-100" />}
      </div>
      <p className="mt-2 text-base text-muted-foreground sm:text-lg">{t(subtitle)}</p>
    </div>
  );

  return (
    <section className="relative mx-auto w-full max-w-[1920px] px-4 py-8 sm:px-6 sm:py-10 lg:px-10 xl:px-12">
      <div className="mb-5 flex items-end justify-between gap-4">
        {slug ? (
          <Link
            to="/kategorie/$slug"
            params={{ slug }}
            className="group/rail min-w-0 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {Header}
          </Link>
        ) : (
          <div className="group/rail">{Header}</div>
        )}

        {slug && (
          <Link
            to="/kategorie/$slug"
            params={{ slug }}
            className="hidden min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-sm font-bold text-brand-ink transition-colors hover:border-brand hover:text-brand sm:inline-flex"
          >
            {t("Alle ansehen")} <ArrowRight className="h-3 w-3" />
          </Link>
        )}
      </div>

      <div className="relative">
        <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 no-scrollbar">
          {items.map((l) => <ListingCard key={l.id} l={l} />)}
        </div>
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-12 bg-gradient-to-l from-surface to-transparent sm:block" />
      </div>
    </section>
  );
}

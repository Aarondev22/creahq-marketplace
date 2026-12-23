import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { Hero } from "@/components/landing/Hero";
import { DiscoverRail } from "@/components/landing/DiscoverRail";
import { SellerInvite } from "@/components/landing/SellerInvite";
import { FaqStickerBoard } from "@/components/landing/FaqStickerBoard";
import { ThemeHintBanner } from "@/components/ThemeHintBanner";
import { fetchTopWeek, fetchFresh, fetchProSpotlight, fetchHiddenGems } from "@/lib/listings.functions";
import { PRODUCT_CATEGORIES } from "@/lib/categories";

const HOME_STALE_TIME = 30 * 60 * 1000;
const topQuery = queryOptions({ queryKey: ["top-week"], queryFn: () => fetchTopWeek(), staleTime: HOME_STALE_TIME });
const freshQuery = queryOptions({ queryKey: ["fresh"], queryFn: () => fetchFresh(), staleTime: HOME_STALE_TIME });
const proQuery = queryOptions({ queryKey: ["pro-spotlight"], queryFn: () => fetchProSpotlight(), staleTime: HOME_STALE_TIME });
const gemsQuery = queryOptions({ queryKey: ["hidden-gems"], queryFn: () => fetchHiddenGems(), staleTime: HOME_STALE_TIME });

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "CreaHQ — Mach deins. Find ihres." },
      { name: "description", content: "CreaHQ: Kreativprodukte entdecken, eigene Shops gestalten und digitale Downloads finden." },
      { property: "og:title", content: "CreaHQ — Mach deins. Find ihres." },
      { property: "og:description", content: "Kreativprodukte und individuelle Shops von echten Creatorn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(topQuery),
      context.queryClient.ensureQueryData(freshQuery),
      context.queryClient.ensureQueryData(proQuery),
      context.queryClient.ensureQueryData(gemsQuery),
    ]);
  },
  component: Index,
  pendingComponent: () => (
    <div className="page-shell space-y-6 py-16">
      <div className="h-56 animate-pulse rounded-3xl bg-muted" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-56 animate-pulse rounded-3xl bg-muted" />
        ))}
      </div>
    </div>
  ),
  errorComponent: ({ error }) => <div className="p-10 text-center text-sm text-muted-foreground">{(error as Error).message}</div>,
  notFoundComponent: () => <div className="p-10 text-center text-sm">Nicht gefunden.</div>,

});

function Index() {
  const { data: top } = useSuspenseQuery(topQuery);
  const { data: fresh } = useSuspenseQuery(freshQuery);
  const { data: pro } = useSuspenseQuery(proQuery);
  const { data: gems } = useSuspenseQuery(gemsQuery);
  return (
    <div className="relative">
      <ThemeHintBanner />
      <Hero />
      <div className="mx-auto w-full max-w-[1920px] px-4 pt-6 sm:px-6 lg:px-10 xl:px-12">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Kategorien</span>
          {PRODUCT_CATEGORIES.filter((category) => category.slug !== "weiteres").map((category) => (
            <Link
              key={category.slug}
              to="/kategorie/$slug"
              params={{ slug: category.slug }}
              className="inline-flex min-h-9 items-center rounded-full border border-border bg-card px-3.5 text-xs font-bold text-brand-ink transition-colors hover:border-brand hover:text-brand"
            >
              {category.label}
            </Link>
          ))}
          <Link
            to="/kategorien"
            className="inline-flex min-h-9 items-center rounded-full bg-brand-soft px-3.5 text-xs font-bold text-brand-ink transition-colors hover:bg-brand hover:text-primary-foreground"
          >
            Alle Kategorien
          </Link>
        </div>
      </div>
      <div id="entdecken" className="scroll-mt-24">
        <DiscoverRail slug="top-10" title="Top 10 gerade beliebt" subtitle="Die meistverkauften Produkte der letzten 7 Tage." items={top?.slice(0, 10)} />
        <DiscoverRail slug="pro-spotlight" title="Pro Spotlight Drops" subtitle="Aktive Produkte von Pro-Creatorn, regelmäßig neu gemischt." items={pro?.slice(0, 10)} />
        <DiscoverRail slug="frisch" title="Frisch reingekommen" subtitle="Die neuesten veröffentlichten Produkte." items={fresh?.slice(0, 10)} />
        <DiscoverRail slug="perlen" title="Versteckte Perlen" subtitle="Neue Produkte von Creatorn mit höchstens drei bestätigten Verkäufen." items={gems?.slice(0, 10)} />
      </div>
      <SellerInvite />
      <FaqStickerBoard />
    </div>
  );
}

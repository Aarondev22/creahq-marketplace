import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { Hero } from "@/components/landing/Hero";
import { DiscoverRail } from "@/components/landing/DiscoverRail";
import { SellerInvite } from "@/components/landing/SellerInvite";
import { FaqStickerBoard } from "@/components/landing/FaqStickerBoard";
import { fetchTopWeek, fetchFresh, fetchProSpotlight, fetchHiddenGems } from "@/lib/listings.functions";

const topQuery = queryOptions({ queryKey: ["top-week"], queryFn: () => fetchTopWeek() });
const freshQuery = queryOptions({ queryKey: ["fresh"], queryFn: () => fetchFresh() });
const proQuery = queryOptions({ queryKey: ["pro-spotlight"], queryFn: () => fetchProSpotlight(), staleTime: 3 * 60 * 60 * 1000 });
const gemsQuery = queryOptions({ queryKey: ["hidden-gems"], queryFn: () => fetchHiddenGems() });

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
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-16">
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
      <Hero />
      <div id="entdecken" className="scroll-mt-24">
        <DiscoverRail slug="top-10" title="Top 10 gerade beliebt" subtitle="Was die Community diese Woche feiert." emptyMessage="Hier wohnen die 10 beliebtesten Sachen. Aktuell ist es noch ganz still." items={top?.slice(0, 10)} />
        <DiscoverRail slug="pro-spotlight" title="Pro Spotlight Drops" subtitle="Aktive Drops von Pro-Creatorn." emptyMessage="Aktuell keine Pro-Drops verfügbar." items={pro?.slice(0, 10)} />
        <DiscoverRail slug="frisch" title="Frisch reingekommen" subtitle="Die neuesten Drops aus den Werkstätten." emptyMessage="Brandneu, sobald die ersten Creator drücken auf 'Veröffentlichen'." items={fresh} />
        <DiscoverRail slug="perlen" title="Versteckte Perlen" subtitle="Neue Entdeckungen von Creatorn mit wenigen Verkäufen." emptyMessage="Aktuell keine neuen Perlen gefunden." items={gems?.slice(0, 10)} />
      </div>
      <SellerInvite />
      <FaqStickerBoard />
    </div>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { Hero } from "@/components/landing/Hero";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { DiscoverRail } from "@/components/landing/DiscoverRail";
import { SellerInvite } from "@/components/landing/SellerInvite";
import { FaqStickerBoard } from "@/components/landing/FaqStickerBoard";
import { ThemeHintBanner } from "@/components/ThemeHintBanner";
import { SellerLifecycleBanner } from "@/components/SellerLifecycleBanner";
import { fetchTopWeek, fetchFresh, fetchProSpotlight, fetchHiddenGems } from "@/lib/listings.functions";

const HOME_STALE_TIME = 30 * 60 * 1000;
const topQuery = queryOptions({ queryKey: ["top-week"], queryFn: () => fetchTopWeek(), staleTime: HOME_STALE_TIME });
const freshQuery = queryOptions({ queryKey: ["fresh"], queryFn: () => fetchFresh(), staleTime: HOME_STALE_TIME });
const proQuery = queryOptions({ queryKey: ["pro-spotlight"], queryFn: () => fetchProSpotlight(), staleTime: HOME_STALE_TIME });
const gemsQuery = queryOptions({ queryKey: ["hidden-gems"], queryFn: () => fetchHiddenGems(), staleTime: HOME_STALE_TIME });

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "CreaHQ — Design Service mit Paketen und Treuhand" },
      { name: "description", content: "CreaHQ: Design Service mit Paketen, Briefing, Lieferung, Überarbeitung und 10 Tagen Treuhand finden oder anbieten." },
      { property: "og:title", content: "CreaHQ — Design Service mit Paketen und Treuhand" },
      { property: "og:description", content: "Design Service: Website Building, Design, Video & Audio, Gaming, Automationen und 3D-Druck von echten Anbietern." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://creahq.lovable.app/" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": "https://creahq.lovable.app/#organization",
              name: "CreaHQ",
              url: "https://creahq.lovable.app/",
              logo: "https://creahq.lovable.app/icon-512.png",
            },
            {
              "@type": "WebSite",
              "@id": "https://creahq.lovable.app/#website",
              name: "CreaHQ",
              url: "https://creahq.lovable.app/",
              inLanguage: "de",
              publisher: { "@id": "https://creahq.lovable.app/#organization" },
              potentialAction: {
                "@type": "SearchAction",
                target: "https://creahq.lovable.app/browse?q={search_term_string}",
                "query-input": "required name=search_term_string",
              },
            },
          ],
        }),
      },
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
      <SellerLifecycleBanner />
      <Hero />
      <HowItWorks />
      <div id="entdecken" className="scroll-mt-24">
        <DiscoverRail slug="top-10" title="Top 10 gerade beliebt" subtitle="Die meistgebuchten Services der letzten 7 Tage." items={top?.slice(0, 10)} />
        <DiscoverRail slug="pro-spotlight" title="Pro Spotlight Drops" subtitle="Aktive Service-Angebote von Pro-Anbietern, regelmäßig neu gemischt." items={pro?.slice(0, 10)} />
        <DiscoverRail slug="frisch" title="Frisch reingekommen" subtitle="Die neuesten Service-Angebote." items={fresh?.slice(0, 10)} />
        <DiscoverRail slug="perlen" title="Versteckte Perlen" subtitle="Neue Service-Angebote von Anbietern mit höchstens drei bestätigten Verkäufen." items={gems?.slice(0, 10)} />
      </div>
      <SellerInvite />
      <FaqStickerBoard />
    </div>
  );
}

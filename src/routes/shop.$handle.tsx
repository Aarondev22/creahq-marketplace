import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { ShopView } from "@/components/ShopView";
import { motion } from "motion/react";
import { parseTheme, parseBadges } from "@/lib/shopTheme";
import { ShopCustomContent } from "@/components/ShopCustomContent";
import { parseShopCode } from "@/lib/shopCode";
import { ShopScene, ShopMarquee, ShopBadges, FxCard, accentStyle } from "@/components/ShopFx";
import { fetchShopByHandle } from "@/lib/listings.functions";
import { ListingGridCard, ListingGridSkeleton } from "@/components/ListingGridCard";
import { ReportButton } from "@/components/ReportButton";

const shopQuery = (handle: string) => queryOptions({
  queryKey: ["shop", handle],
  queryFn: () => fetchShopByHandle({ data: { handle } }),
});

export const Route = createFileRoute("/shop/$handle")({
  loader: async ({ params, context }) => {
    const data = await context.queryClient.ensureQueryData(shopQuery(params.handle));
    if (!data) throw notFound();
  },
  head: ({ params }) => ({
    meta: [
      { title: `@${params.handle} — Shop auf CreaHQ` },
      { name: "description", content: `Alle Produkte von @${params.handle} auf CreaHQ: digitale & physische Sachen direkt von Creator zu Käufer.` },
      { property: "og:title", content: `@${params.handle} — Shop auf CreaHQ` },
      { property: "og:description", content: `Stöber durch den Shop von @${params.handle} auf CreaHQ.` },
      { property: "og:type", content: "profile" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ShopPage,
  pendingComponent: () => (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="h-48 animate-pulse rounded-[2rem] bg-brand-soft" />
      <div className="mt-10">
        <ListingGridSkeleton count={8} />
      </div>
    </div>
  ),
  errorComponent: ({ error }) => <div className="p-10 text-center text-sm">{(error as Error).message}</div>,
  notFoundComponent: () => (
    <div className="mx-auto max-w-md px-6 py-24 text-center">
      <Search className="mx-auto h-10 w-10 text-brand" />
      <h1 className="mt-4 font-display text-2xl font-black text-brand-ink">Diesen Shop gibt's (noch) nicht.</h1>
      <p className="mt-2 text-sm text-muted-foreground">Vielleicht ein Tippfehler im Handle?</p>
    </div>
  ),
});

function ShopPage() {
  const { handle } = Route.useParams();
  const { data } = useSuspenseQuery(shopQuery(handle));
  return data ? <ShopView data={data} /> : null;
}

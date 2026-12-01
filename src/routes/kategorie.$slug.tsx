import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, Search } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { ListingGridCard } from "@/components/ListingGridCard";
import { fetchDiscoverListings } from "@/lib/listings.functions";

const KATEGORIEN: Record<string, { title: string; subtitle: string }> = {
  "top-10": { title: "Top 10 gerade beliebt", subtitle: "Die meistverkauften Produkte der letzten 7 Tage." },
  "perfekt-daheim": { title: "Perfekt für daheim", subtitle: "Prints, Sounds & Templates für dein Zuhause." },
  frisch: { title: "Frisch reingekommen", subtitle: "Die neuesten veröffentlichten Produkte." },
  perlen: { title: "Versteckte Perlen", subtitle: "Zufällige Entdeckungen von Creatorn mit wenigen Verkäufen." },
  "pro-spotlight": { title: "Pro Spotlight Drops", subtitle: "Produkte aktiver Pro-Creator, fair rotiert." },
  kuratiert: { title: "Von der Community kuratiert", subtitle: "Produkte aus der Community." },
  illustration: { title: "Illustration", subtitle: "Zeichnung, Print und digitale Kunst." },
  musik: { title: "Musik & Sound", subtitle: "Loops, Samples und Jingles." },
  "3d": { title: "3D & Modelle", subtitle: "Meshes, Rigs und Assets." },
  templates: { title: "Templates", subtitle: "Notion, Figma, Docs und mehr." },
  presets: { title: "Presets", subtitle: "LUTs, Lightroom, Ableton und mehr." },
  schrift: { title: "Schrift", subtitle: "Fonts und Lettering." },
  code: { title: "Code-Snippets", subtitle: "Kleine Bausteine, große Wirkung." },
  fotovideo: { title: "Foto & Video", subtitle: "Presets, Overlays und Footage." },
  coaching: { title: "Coaching", subtitle: "Sessions von Creatorn für Creator." },
  beratung: { title: "Beratung", subtitle: "Reviews, Feedback und Strategie." },
};

const categoryQuery = (slug: string) =>
  queryOptions({
    queryKey: ["discover-category", slug],
    queryFn: () => fetchDiscoverListings({ data: { slug } }),
  });

export const Route = createFileRoute("/kategorie/$slug")({
  loader: ({ params, context }) => context.queryClient.ensureQueryData(categoryQuery(params.slug)),
  head: ({ params }) => {
    const category = KATEGORIEN[params.slug];
    const title = category ? `${category.title} — CreaHQ` : "Kategorie — CreaHQ";
    return {
      meta: [
        { title },
        { name: "description", content: category?.subtitle ?? "Entdecke passende Produkte auf CreaHQ." },
        { property: "og:title", content: title },
        { property: "og:description", content: category?.subtitle ?? "Entdecke passende Produkte auf CreaHQ." },
      ],
    };
  },
  component: CategoryPage,
});

function CategoryPage() {
  const { slug } = Route.useParams();
  const category = KATEGORIEN[slug] ?? { title: slug.replace(/-/g, " "), subtitle: "Passende Produkte entdecken." };
  const { data: listings } = useSuspenseQuery(categoryQuery(slug));

  return (
    <PageShell eyebrow="Entdecken" title={category.title} lead={category.subtitle}>
      <div className="not-prose">
        <div className="mb-6 flex flex-wrap items-center gap-2 text-sm">
          <Link to="/" className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-3 py-1.5 font-bold text-brand-ink hover:bg-brand hover:text-primary-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Zurück
          </Link>
          <Link to="/browse" search={{ q: category.title, kind: "", cat: "", min: "", max: "", sort: "new" }} className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 font-semibold text-brand-ink hover:border-brand hover:text-brand">
            <Search className="h-3.5 w-3.5" /> Suche erweitern
          </Link>
        </div>

        {listings.length ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {listings.map((listing) => <ListingGridCard key={listing.id} listing={listing} />)}
          </div>
        ) : (
          <div className="mt-8 rounded-3xl border border-border bg-card p-8 text-center">
            <h2 className="font-display text-xl font-black text-brand-ink">Noch keine passenden Produkte</h2>
            <p className="mt-2 text-sm text-muted-foreground">Sobald passende Produkte veröffentlicht werden, erscheinen sie hier.</p>
            <Link to="/browse" search={{ q: "", kind: "", cat: "", min: "", max: "", sort: "new" }} className="mt-5 inline-flex rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-primary-foreground">
              Alle Produkte entdecken
            </Link>
          </div>
        )}
      </div>
    </PageShell>
  );
}

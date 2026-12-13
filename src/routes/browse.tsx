import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery, useQuery, queryOptions } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search, SlidersHorizontal, X } from "lucide-react";
import { searchListings, fetchCategories, fetchMarketplaceSettings, type SearchInput } from "@/lib/listings.functions";
import { ListingGridCard } from "@/components/ListingGridCard";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useI18n } from "@/lib/i18n";

type Sort = "new" | "price_asc" | "price_desc";
type Kind = "" | "digital" | "service";

type BrowseSearch = { q: string; kind: Kind; cat: string; min: string; max: string; sort: Sort; page?: number };

const listQuery = (s: SearchInput) =>
  queryOptions({
    queryKey: ["search", s],
    queryFn: () => searchListings({ data: s }),
  });

const catQuery = queryOptions({ queryKey: ["categories"], queryFn: () => fetchCategories() });

function toInput(s: BrowseSearch): SearchInput {
  return {
    q: s.q,
    kind: s.kind,
    category: s.cat,
    min: s.min ? Number(s.min) : 0,
    max: s.max ? Number(s.max) : 0,
    sort: s.sort,
    limit: 48,
    offset: ((s.page ?? 1) - 1) * 48,
  };
}

export const Route = createFileRoute("/browse")({
  validateSearch: (search: Record<string, unknown>): BrowseSearch => ({
    q: typeof search.q === "string" ? search.q : "",
    kind: search.kind === "digital" || search.kind === "service" ? search.kind : "",
    cat: typeof search.cat === "string" ? search.cat : "",
    min: typeof search.min === "string" ? search.min : "",
    max: typeof search.max === "string" ? search.max : "",
    sort: search.sort === "price_asc" || search.sort === "price_desc" ? search.sort : "new",
    page: Number.isSafeInteger(Number(search.page)) && Number(search.page) > 0 ? Number(search.page) : 1,
  }),
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(listQuery(toInput(deps.search))),
  head: () => ({
    meta: [
      { title: "Stöbern & Filtern — CreaHQ" },
      { name: "description", content: "Durchsuche alle Produkte auf CreaHQ: digital oder physisch, nach Preis, Kategorie und Neuheit gefiltert." },
      { property: "og:title", content: "Stöbern & Filtern — CreaHQ" },
      { property: "og:description", content: "Finde Kreativprodukte von echten Creatorn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BrowsePage,
  errorComponent: ({ error }) => <div className="p-10 text-center text-sm">{(error as Error).message}</div>,
  notFoundComponent: () => <div className="p-10 text-center text-sm">Nicht gefunden.</div>,
});

function BrowsePage() {
  const { t } = useI18n();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { data: result } = useSuspenseQuery(listQuery(toInput(search)));
  const items = result.items;
  const page = search.page ?? 1;
  const { data: categories } = useQuery(catQuery);
  const { data: settings } = useQuery({ queryKey: ["platform-settings"], queryFn: () => fetchMarketplaceSettings(), staleTime: 0 });

  const set = (patch: Partial<BrowseSearch>) =>
    navigate({ to: "/browse", search: { ...search, ...patch, page: patch.page ?? 1 }, resetScroll: false });

  const hasFilters = Boolean(search.kind || search.cat || search.min || search.max || search.sort !== "new");

  return (
    <section className="relative page-shell py-9 sm:py-12">
      <span className="paint-splash -right-20 top-5 rotate-[16deg] bg-paint-cyan/15" aria-hidden="true" />
      <div className="mb-2 inline-flex items-center gap-2 rounded-lg bg-brand-soft px-3 py-1 text-xs font-bold uppercase tracking-wide text-brand">
        <Search className="h-3.5 w-3.5" /> {t("Stöbern")}
      </div>
      <h1 className="font-display text-3xl font-extrabold text-brand-ink sm:text-5xl">
        {search.q ? <>{t("Ergebnisse für")} „<span className="text-brand">{search.q}</span>"</> : t("Alles auf einen Blick")}
      </h1>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-soft px-4 py-3">
        <p className="font-bold text-brand-ink">{items.length} {t(items.length === 1 ? "Produkt auf dieser Seite" : "Produkte auf dieser Seite")}</p>
        <div className="inline-flex max-w-full items-center rounded-full border border-brand/20 bg-card p-1 shadow-sm">
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-sm font-bold text-brand-ink hover:bg-brand-soft">
                <SlidersHorizontal className="h-4 w-4" /> {t("Filter")}{hasFilters ? ` · ${t("aktiv")}` : ""}
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] space-y-4 rounded-2xl border-border bg-card p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-bold text-brand-ink">{t("Produkte filtern")}</h2>
                {hasFilters && (
                  <button type="button" onClick={() => set({ kind: "", cat: "", min: "", max: "", sort: "new" })} className="inline-flex min-h-9 items-center gap-1 text-xs font-bold text-brand hover:underline">
                    <X className="h-3.5 w-3.5" /> {t("Zurücksetzen")}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <Chip label={t("Alles")} active={search.kind === ""} onClick={() => set({ kind: "" })} />
                <Chip label={t("Digital")} active={search.kind === "digital"} onClick={() => set({ kind: "digital" })} />
                <Chip label={settings?.physicalEnabled ? t("Physisch") : `${t("Physisch")} · ${t("aus")}`} active={search.kind === "service"} onClick={() => set({ kind: "service" })} />
              </div>
              <label className="block text-xs font-bold text-muted-foreground">
                {t("Kategorie")}
                <select value={search.cat} onChange={(e) => set({ cat: e.target.value })} className="mt-1.5 min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm font-medium text-brand-ink">
                  <option value="">{t("Alle Kategorien")}</option>
                  {(categories ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-bold text-muted-foreground">{t("Preis ab €")}
                  <input type="number" min={0} inputMode="decimal" value={search.min} onChange={(e) => set({ min: e.target.value })} className="mt-1.5 min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-brand-ink" />
                </label>
                <label className="text-xs font-bold text-muted-foreground">{t("Preis bis €")}
                  <input type="number" min={0} inputMode="decimal" value={search.max} onChange={(e) => set({ max: e.target.value })} className="mt-1.5 min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-brand-ink" />
                </label>
              </div>
            </PopoverContent>
          </Popover>
          <span className="h-6 w-px bg-border" aria-hidden="true" />
          <label className="flex min-h-10 items-center gap-2 rounded-full pl-3 pr-2 text-sm font-bold text-brand-ink">
            <span className="hidden sm:inline">{t("Sortieren nach")}</span>
            <span className="sm:hidden">{t("Sortieren")}</span>
            <select aria-label={t("Sortieren nach")} value={search.sort} onChange={(e) => set({ sort: e.target.value as Sort })} className="max-w-32 rounded-full bg-transparent py-2 text-xs font-semibold outline-none">
              <option value="new">{t("Neueste")}</option>
              <option value="price_asc">Preis ↑</option>
              <option value="price_desc">Preis ↓</option>
            </select>
          </label>
        </div>
      </div>

      {items.length === 0 ? (
         <div className="mt-12 grid place-items-center rounded-2xl border-2 border-dashed border-brand/30 bg-card/60 p-12 text-center">
          <p className="font-display text-xl font-bold text-brand-ink">{t("Hier ist gerade nichts zu holen.")}</p>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            {t("Probier weniger Filter oder ein anderes Wort. Oder lad selbst was hoch —")}{" "}
            <Link to="/verkaufen/guide" className="font-semibold text-brand hover:underline">{t("Shop eröffnen →")}</Link>
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((l) => (
            <ListingGridCard key={l.id} listing={l} />
          ))}
        </div>
      )}
      {(page > 1 || result.hasMore) && (
        <nav aria-label={t("Produktseiten")} className="mt-8 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => set({ page: page - 1 })}
            className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border px-4 text-sm font-semibold text-brand-ink hover:border-brand disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ChevronLeft className="h-4 w-4" /> {t("Zurück")}
          </button>
          <span className="text-sm font-semibold text-muted-foreground">{t("Seite")} {page}</span>
          <button
            type="button"
            disabled={!result.hasMore}
            onClick={() => set({ page: page + 1 })}
            className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border px-4 text-sm font-semibold text-brand-ink hover:border-brand disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("Weitere Produkte")} <ChevronRight className="h-4 w-4" />
          </button>
        </nav>
      )}
    </section>
  );
}

function Chip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
       className={`inline-flex min-h-10 min-w-0 items-center justify-center whitespace-nowrap rounded-xl px-2 text-xs font-bold transition-all ${
         active ? "bg-brand text-primary-foreground brand-glow" : "border border-border bg-surface text-brand-ink hover:border-brand hover:bg-brand-soft"
      }`}
    >
      {label}
    </button>
  );
}

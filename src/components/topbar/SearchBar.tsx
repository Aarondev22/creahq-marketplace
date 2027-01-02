import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, Package, Search, Store, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { fetchPopularSearches, fetchQuickSearch } from "@/lib/listings.functions";
import { useI18n } from "@/lib/i18n";
import {
  addRecentSearch,
  loadRecentSearches,
  saveRecentSearches,
  searchDropdownState,
  SEARCH_POPULAR_FALLBACK,
  SEARCH_RESULT_LIMIT,
} from "@/lib/search-rules";

type Row =
  | { kind: "product"; id: string; title: string; cover_url: string | null; price_cents: number; handle: string | null }
  | { kind: "shop"; id: string; handle: string; name: string | null; image_url: string | null };

export function SearchBar() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const getQuickSearch = useServerFn(fetchQuickSearch);
  const getPopular = useServerFn(fetchPopularSearches);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  const { data: popularData } = useQuery({
    queryKey: ["popular-searches"],
    queryFn: () => getPopular(),
    staleTime: 5 * 60 * 1000,
    enabled: open,
  });
  const popular = popularData?.length ? popularData : [...SEARCH_POPULAR_FALLBACK];

  useEffect(() => {
    setRecent(loadRecentSearches(typeof window !== "undefined" ? window.localStorage : null));
  }, []);

  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setRows([]);
      setSearching(false);
      setError(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const result = await getQuickSearch({ data: { q: term } });
        if (!active) return;
        const combined: Row[] = [
          ...result.products.map((product): Row => ({
            kind: "product",
            id: product.id,
            title: product.title,
            cover_url: product.cover_url,
            price_cents: product.price_cents,
            handle: product.seller_handle,
          })),
          ...result.shops.map((shop): Row => ({
            kind: "shop",
            id: shop.id,
            handle: shop.handle,
            name: shop.display_name,
            image_url: shop.image_url,
          })),
        ].slice(0, SEARCH_RESULT_LIMIT);
        setRows(combined);
        setError(false);
      } catch {
        if (active) {
          setRows([]);
          setError(true);
        }
      } finally {
        if (active) setSearching(false);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [getQuickSearch, q]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const state = useMemo(
    () => searchDropdownState(q, recent, popular, rows),
    [q, recent, popular, rows],
  );

  function remember(term: string) {
    const next = addRecentSearch(recent, term);
    setRecent(next);
    saveRecentSearches(typeof window !== "undefined" ? window.localStorage : null, next);
  }

  function search(query: string) {
    const term = query.trim();
    if (!term) return;
    remember(term);
    setOpen(false);
    setQ(term);
    navigate({ to: "/browse", search: { q: term } as never });
  }

  function removeRecent(term: string) {
    const next = recent.filter((entry) => entry !== term);
    setRecent(next);
    saveRecentSearches(typeof window !== "undefined" ? window.localStorage : null, next);
  }

  function clearRecent() {
    setRecent([]);
    saveRecentSearches(typeof window !== "undefined" ? window.localStorage : null, []);
  }

  function openRow(row: Row) {
    const term = q.trim();
    if (term) remember(term);
    setOpen(false);
    if (row.kind === "product") navigate({ to: "/listing/$id", params: { id: row.id } });
    else navigate({ to: "/shop/$handle", params: { handle: row.handle } });
  }

  function formatPrice(cents: number) {
    return cents === 0 ? "Kostenlos" : `${(cents / 100).toFixed(2).replace(".", ",")} €`;
  }

  return (
    <div ref={wrap} className="relative w-full">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          search(q);
        }}
        className="group relative flex h-12 w-full items-center gap-2 rounded-full border border-border bg-card pl-4 pr-1 shadow-sm transition-all focus-within:border-brand focus-within:brand-glow"
      >
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          value={q}
          onChange={(event) => {
            setQ(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder={t("Design Services, Kategorien und Ideen suchen …")}
          aria-label={t("Design Services und Kategorien suchen")}
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls="search-suggestions"
          className="min-w-0 flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </form>

      {open && (
        <div
          id="search-suggestions"
          role="dialog"
          aria-label={t("Suchvorschläge")}
          className="absolute left-0 right-0 top-12 z-50 max-h-[75vh] overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl"
        >
          {state.mode === "empty" && (
            <div className="pb-2">
              {state.recent.length > 0 && (
                <section aria-label={t("Letzte Suchen")}>
                  <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t("Letzte Suchen")}</span>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={clearRecent}
                      className="text-xs font-semibold text-brand hover:underline"
                    >
                      {t("Alle löschen")}
                    </button>
                  </div>
                  <ul>
                    {state.recent.map((term) => (
                      <li key={term} className="flex items-center">
                        <button
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => search(term)}
                          className="flex min-h-10 flex-1 items-center gap-3 px-4 text-left text-sm font-medium text-brand-ink hover:bg-brand-soft"
                        >
                          <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          <span className="truncate">{term}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`${term} entfernen`}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => removeRecent(term)}
                          className="grid h-10 w-10 shrink-0 place-items-center text-muted-foreground hover:text-brand-ink"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <section aria-label={t("Momentan beliebt")}>
                <div className="px-4 pb-1 pt-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">{t("Momentan beliebt")}</div>
                <ul>
                  {state.popular.map((term) => (
                    <li key={term}>
                      <button
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => search(term)}
                        className="flex min-h-10 w-full items-center gap-3 px-4 text-left text-sm font-medium text-brand-ink hover:bg-brand-soft"
                      >
                        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{term}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}

          {state.mode === "active" && (
            <div>
              {searching && state.results.length === 0 ? (
                <p className="px-4 py-4 text-sm text-muted-foreground">{t("Suche läuft …")}</p>
              ) : error ? (
                <p className="px-4 py-4 text-sm text-muted-foreground">
                  {t("Suchvorschläge sind gerade nicht verfügbar. Du kannst trotzdem Enter drücken, um zu suchen.")}
                </p>
              ) : state.results.length === 0 ? (
                <p className="px-4 py-4 text-sm text-muted-foreground">
                  {t("Keine passenden Begriffe gefunden. Drücke Enter, um die Produkte trotzdem zu durchsuchen.")}
                </p>
              ) : (
                <ul className="pt-1">
                  {state.results.map((row) => (
                    <li key={`${row.kind}-${row.id}`}>
                      <button
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => openRow(row)}
                        className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-brand-soft"
                      >
                        <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-brand-soft text-brand">
                          {row.kind === "product" ? (
                            row.cover_url ? (
                              <img src={row.cover_url} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <Package className="h-4 w-4" />
                            )
                          ) : row.image_url ? (
                            <img src={row.image_url} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <Store className="h-4 w-4" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-brand-ink">
                            {row.kind === "product" ? row.title : row.name ?? `@${row.handle}`}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {row.kind === "product" ? (row.handle ? `@${row.handle}` : "Creator") : `@${row.handle} · Shop`}
                          </span>
                        </span>
                        {row.kind === "product" && (
                          <span className="shrink-0 text-xs font-bold text-brand">{formatPrice(row.price_cents)}</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => search(q)}
                className="flex min-h-11 w-full items-center justify-between border-t border-border px-4 text-left text-sm font-bold text-brand hover:bg-brand-soft"
              >
                {t("Alle Ergebnisse für")} „{q.trim()}“ {t("anzeigen")}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

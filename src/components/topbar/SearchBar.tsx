import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { fetchSearchSuggestions } from "@/lib/listings.functions";
import { useI18n } from "@/lib/i18n";

export function SearchBar() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const getSuggestions = useServerFn(fetchSearchSuggestions);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestionsError, setSuggestionsError] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const queryParts = q.trim().split(/\s+/).filter(Boolean);
  const prefix = queryParts[queryParts.length - 1] ?? "";
  const precedingWords = queryParts.slice(0, -1);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const terms = await getSuggestions({ data: { prefix } });
        if (active) {
          setSuggestions(terms);
          setSuggestionsError(false);
        }
      } catch {
        if (active) {
          setSuggestions([]);
          setSuggestionsError(true);
        }
      }
    }, 120);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [getSuggestions, open, prefix]);

  function search(query: string) {
    const term = query.trim();
    if (!term) return;
    setOpen(false);
    setQ(term);
    navigate({ to: "/browse", search: { q: term } as never });
  }

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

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
          placeholder={t("Produkte, Kategorien und Ideen suchen …")}
          aria-label={t("Produkte und Kategorien suchen")}
          aria-expanded={open}
          aria-controls="search-suggestions"
          className="min-w-0 flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </form>

      {open && (
        <div
          id="search-suggestions"
          className="absolute left-0 right-0 top-12 z-50 overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        >
          <div className="px-4 pb-2 pt-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {prefix ? t("Begriffe aus Produkten und Kategorien") : t("Beliebte Begriffe")}
          </div>
          {suggestions.length ? (
            <ul className="pb-2">
              {suggestions.map((term) => {
                const suggestion = [...precedingWords, term].join(" ");
                return (
                  <li key={term}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => search(suggestion)}
                    className="flex min-h-10 w-full items-center gap-3 px-4 text-left text-sm font-medium text-brand-ink hover:bg-brand-soft"
                  >
                    <Search className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>{suggestion}</span>
                  </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-4 pb-3 text-sm text-muted-foreground">
              {suggestionsError
                ? t("Suchvorschläge sind gerade nicht verfügbar. Du kannst trotzdem Enter drücken, um zu suchen.")
                : prefix
                  ? t("Keine passenden Begriffe gefunden. Drücke Enter, um die Produkte trotzdem zu durchsuchen.")
                  : t("Noch keine veröffentlichten Produkte für Suchvorschläge.")}
            </p>
          )}
          {q.trim() && (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => search(q)}
              className="flex min-h-11 w-full items-center justify-between border-t border-border px-4 text-left text-sm font-bold text-brand hover:bg-brand-soft"
            >
              {t("Alle Ergebnisse für")} „{q.trim()}“ anzeigen
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

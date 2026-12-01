import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const SEARCH_SUGGESTIONS = [
  "T-Shirts",
  "Tisch",
  "Templates",
  "3D-Druck",
  "Presets",
  "Notion",
  "Schriftarten",
  "Sticker",
  "Wallpapers",
  "Soundeffekte",
  "Logos",
  "Illustrationen",
];

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]/g, "");
}

export function SearchBar() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const normalizedQuery = normalize(q.trim());
  const suggestions = (normalizedQuery
    ? SEARCH_SUGGESTIONS.filter((term) => normalize(term).startsWith(normalizedQuery))
    : SEARCH_SUGGESTIONS
  ).slice(0, 6);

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
        className="group relative flex h-11 w-full items-center gap-2 rounded-full border border-border bg-card pl-4 pr-1 shadow-sm transition-all focus-within:border-brand focus-within:brand-glow"
      >
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          value={q}
          onChange={(event) => {
            setQ(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Produkte, Kategorien und Ideen suchen …"
          aria-label="Produkte und Kategorien suchen"
          aria-expanded={open}
          aria-controls="search-suggestions"
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </form>

      {open && (
        <div
          id="search-suggestions"
          className="absolute left-0 right-0 top-12 z-50 overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        >
          <div className="px-4 pb-2 pt-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {normalizedQuery ? "Suchvorschläge" : "Beliebte Suchanfragen"}
          </div>
          {suggestions.length ? (
            <ul className="pb-2">
              {suggestions.map((term) => (
                <li key={term}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => search(term)}
                    className="flex min-h-10 w-full items-center gap-3 px-4 text-left text-sm font-medium text-brand-ink hover:bg-brand-soft"
                  >
                    <Search className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>{term}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : normalizedQuery ? (
            <p className="px-4 pb-3 text-sm text-muted-foreground">
              Keine Vorschläge – drücke Enter, um alle passenden Produkte und Kategorien zu durchsuchen.
            </p>
          ) : null}
          {q.trim() && (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => search(q)}
              className="flex min-h-11 w-full items-center justify-between border-t border-border px-4 text-left text-sm font-bold text-brand hover:bg-brand-soft"
            >
              Alle Ergebnisse für „{q.trim()}“ anzeigen
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

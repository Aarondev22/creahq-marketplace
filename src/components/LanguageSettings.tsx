import { useEffect, useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { getInitialLanguage, setLanguage, supportedLanguages, type LanguageCode } from "@/lib/locale";
import { useI18n } from "@/lib/i18n";

export function LanguageSettings() {
  const { t } = useI18n();
  const [current, setCurrent] = useState("de");
  const [query, setQuery] = useState("");
  useEffect(() => { setCurrent(getInitialLanguage()); }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return supportedLanguages;
    return supportedLanguages.filter(({ code, label }) => label.toLowerCase().includes(q) || code.toLowerCase().includes(q));
  }, [query]);

  function pick(code: LanguageCode, label: string) {
    setLanguage(code);
    setCurrent(code);
    toast.success(`${t("Sprache")}: ${label}`);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Sprache suchen")}
          aria-label={t("Sprache suchen")}
          className="h-11 pl-9"
        />
      </div>

      <ul role="listbox" aria-label={t("Sprache wählen")} className="flex flex-col overflow-hidden rounded-xl border border-border">
        {filtered.map(({ code, label }) => {
          const active = current === code;
          return (
            <li key={code} className="border-b border-border last:border-b-0">
              <button
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => pick(code, label)}
                className={`flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left text-sm transition-colors hover:bg-muted ${active ? "bg-muted font-semibold" : ""}`}
              >
                <span className="flex items-center gap-3">
                  <span className="w-7 font-mono text-xs uppercase text-muted-foreground">{code}</span>
                  {label}
                </span>
                {active && <Check className="h-4 w-4 text-brand" />}
              </button>
            </li>
          );
        })}
        {filtered.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">{t("Keine Sprache gefunden")}</li>}
      </ul>

      <p className="text-sm leading-relaxed text-muted-foreground">
        {t("Beim ersten Besuch richten wir uns nach der bevorzugten Sprache deines Browsers. Deine manuelle Auswahl bleibt gespeichert. Viele Texte werden noch auf Deutsch angezeigt, weil die Übersetzungen der Oberfläche noch unvollständig sind.")}
      </p>
    </div>
  );
}

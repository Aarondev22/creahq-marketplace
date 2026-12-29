import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Eye, EyeOff, KeyRound, Trash2 } from "lucide-react";
import { fetchAdminPlatformSettings, saveAiApiKey, saveModerationMode } from "@/lib/platform-settings.functions";
import type { ModerationMode } from "@/lib/hero-slides";

export function AiAutopilotSettings() {
  const getSettings = useServerFn(fetchAdminPlatformSettings);
  const saveMode = useServerFn(saveModerationMode);
  const saveKey = useServerFn(saveAiApiKey);
  const [mode, setMode] = useState<ModerationMode>("manual");
  const [masked, setMasked] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getSettings()
      .then((s) => {
        if (cancelled) return;
        setMode(s.moderationMode);
        setMasked(s.apiKeyMasked);
      })
      .catch((e: Error) => toast.error(e.message))
      .finally(() => !cancelled && setLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [getSettings]);

  async function changeMode(next: ModerationMode) {
    if (next === mode) return;
    if (next === "ai_autopilot" && !masked) return toast.error("Hinterlege zuerst einen API-Key.");
    setBusy(true);
    try {
      await saveMode({ data: { mode: next } });
      setMode(next);
      toast.success(next === "ai_autopilot" ? "KI-Autopilot aktiviert." : "Manueller Modus aktiv.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function storeKey(key: string) {
    setBusy(true);
    try {
      const res = await saveKey({ data: { key } });
      setMasked(res.apiKeyMasked);
      setKeyInput("");
      setShowKey(false);
      if (!res.apiKeyMasked) setMode("manual");
      toast.success(res.apiKeyMasked ? "API-Key gespeichert." : "API-Key entfernt – manueller Modus aktiv.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="ai-autopilot-heading" className="mb-4 flex flex-col gap-3 rounded-2xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="ai-autopilot-heading" className="text-sm font-bold text-foreground">Meldungen & Streitfälle</h3>
        {loaded && (
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
              masked ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
            }`}
          >
            {masked ? "API-Key aktiv" : "Kein Key hinterlegt (Manuell aktiv)"}
          </span>
        )}
      </div>

      <div role="radiogroup" aria-labelledby="ai-autopilot-heading" className="grid grid-cols-2 gap-1 rounded-full border border-border p-1">
        {([
          ["manual", "Manuell"],
          ["ai_autopilot", "KI-Autopilot"],
        ] as [ModerationMode, string][]).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            disabled={busy || !loaded}
            onClick={() => changeMode(value)}
            className={`min-h-9 rounded-full text-xs font-bold transition ${
              mode === value ? "bg-brand text-primary-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {mode === "manual"
          ? "Alle Meldungen und Reklamationen landen wie gewohnt direkt bei dir."
          : "Neue Meldungen und eskalierte Bestellfälle prüft die KI automatisch und antwortet im Chat. Verbotene Produkte sperrt und löscht sie sofort. Bei anstößigen Shop-Inhalten warnt sie mit 24 Stunden Frist; danach wird der Shop gesperrt. Bei Beleidigungen warnt sie ohne Frist; nach 3 Verwarnungen sperrt sie das Konto. Unklare Fälle landen mit Hinweis bei dir. Meldet ein Nutzer erneut, bleibt der Fall immer manuell."}
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (keyInput.trim()) storeKey(keyInput);
        }}
        className="flex flex-col gap-1.5"
      >
        <label htmlFor="ai-api-key" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          API-Schlüssel (OpenAI / Anthropic)
        </label>
        <div className="flex gap-1.5">
          <div className="relative flex-1">
            <KeyRound aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="ai-api-key"
              type={showKey ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder={masked ?? "sk-…"}
              className="w-full rounded-xl border border-border bg-background py-2 pl-9 pr-10 font-mono text-sm text-foreground outline-none focus:border-brand"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? "Key verbergen" : "Key anzeigen"}
              className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:text-foreground"
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <button
            type="submit"
            disabled={busy || !keyInput.trim()}
            className="min-h-10 shrink-0 rounded-xl bg-brand px-3 text-xs font-bold text-primary-foreground disabled:opacity-50"
          >
            Key speichern
          </button>
          {masked && (
            <button
              type="button"
              disabled={busy}
              onClick={() => storeKey("")}
              aria-label="Key entfernen"
              title="Key entfernen"
              className="grid min-h-10 w-10 shrink-0 place-items-center rounded-xl border border-border text-muted-foreground hover:text-foreground"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Der Key wird nur serverseitig gespeichert und nie vollständig angezeigt.</p>
      </form>
    </section>
  );
}

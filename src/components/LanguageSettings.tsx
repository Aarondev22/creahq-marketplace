import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { FlagLangDoodle } from "@/components/FlagLangDoodle";
import { List, Paintbrush, Check } from "lucide-react";
import { toast } from "sonner";
import { getInitialLanguage, setLanguage, supportedLanguages, type LanguageCode } from "@/lib/locale";
import { useI18n } from "@/lib/i18n";
export function LanguageSettings() {
  const { t } = useI18n();
  const [mode, setMode] = useState<"list" | "draw">("list");
  const [current, setCurrent] = useState("de");
  useEffect(() => { setCurrent(getInitialLanguage()); }, []);
  function pick(code: LanguageCode, label: string) {
    setLanguage(code);
    setCurrent(code);
    toast.success(`Sprache: ${label}`);
  }
  return <div className="space-y-5">
    <div className="grid grid-cols-2 gap-2">
      <Button variant={mode === "list" ? "secondary" : "outline"} className="h-auto min-h-11 whitespace-normal" onClick={() => setMode("list")}><List /> {t("Wählen")}</Button>
      <Button variant={mode === "draw" ? "secondary" : "outline"} className="h-auto min-h-11 whitespace-normal" onClick={() => setMode("draw")}><Paintbrush /> {t("Malen")}</Button>
    </div>
    {mode === "list" ? <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">{supportedLanguages.map(({ code, label }) => <Button key={code} variant="outline" className="min-h-11 justify-between" aria-pressed={current === code} onClick={() => pick(code, label)}>{label}{current === code && <Check />}</Button>)}</div>
      <p className="text-sm text-muted-foreground">{t("Beim ersten Besuch richten wir uns nach der bevorzugten Sprache deines Browsers. Deine manuelle Auswahl bleibt gespeichert. Viele Texte werden noch auf Deutsch angezeigt, weil die Übersetzungen der Oberfläche noch unvollständig sind.")}</p>
    </div> : <FlagLangDoodle onClose={() => setMode("list")} />}
  </div>;
}

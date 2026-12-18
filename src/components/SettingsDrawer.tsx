import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Settings, Store, Sun, Moon, Languages, ShoppingBag, ShieldCheck, ArrowLeft, ChevronRight, ExternalLink, Check, RotateCcw } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useTheme, HERO_THEMES } from "@/hooks/useTheme";
import { useAuth } from "@/hooks/useAuth";
import { LanguageSettings } from "@/components/LanguageSettings";
import { AccountSettings } from "@/components/AccountSettings";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
const sections = [
  { id: "shop", label: "Dein Shop", icon: Store }, { id: "brightness", label: "Helligkeit", icon: Sun },
  { id: "language", label: "Sprache", icon: Languages }, { id: "orders", label: "Meine Bestellungen", icon: ShoppingBag },
  { id: "security", label: "Konto & Sicherheit", icon: ShieldCheck },
] as const;
export function SettingsDrawer({ open, onOpenChange, initialSection }: { open: boolean; onOpenChange: (open: boolean) => void; initialSection?: string | null }) {
  const { t } = useI18n();
  const [section, setSection] = useState<string | null>(initialSection ?? null);
  useEffect(() => {
    if (open) setSection(initialSection ?? null);
  }, [open, initialSection]);
  const { mode, setMode, themeId, setTheme, resetTheme, backgroundsEnabled, toggleBackgrounds } = useTheme(); const { user } = useAuth();
  const { data: profile } = useQuery({ queryKey: ["profile", "settings", user?.id], enabled: !!user && open, queryFn: async () => {
    if (!user) return null;
    const { data } = await supabase.from("profiles").select("handle").eq("id", user.id).maybeSingle(); return data;
  } });
  const selected = sections.find(s => s.id === section);
  return <Sheet open={open} onOpenChange={value => { onOpenChange(value); if (!value) setSection(null); }}>
    <SheetContent side="left" className="w-[88vw] max-w-[460px] overflow-y-auto bg-background p-0 sm:w-[36vw] sm:min-w-[360px] sm:max-w-[460px]">
      <SheetHeader className="border-b border-border px-6 py-6 text-left"><SheetTitle className="flex items-center gap-2 text-xl"><Settings className="h-5 w-5" /> {t("Einstellungen")}</SheetTitle><SheetDescription className="sr-only">{t("Shop, Helligkeit, Sprache, Bestellungen und Kontosicherheit")}</SheetDescription></SheetHeader>
      <div className="px-6 py-5">
        {!selected ? <nav aria-label={t("Einstellungen")}>{sections.map((s, i) => <Button key={s.id} variant="ghost" className="h-auto min-h-16 w-full justify-start gap-3 rounded-none border-b border-border px-0 text-left" onClick={() => setSection(s.id)}><s.icon className="text-muted-foreground" /><span className="flex-1">{i + 1}. {t(s.label)}</span><ChevronRight /></Button>)}</nav> : <>
          <Button variant="ghost" className="mb-5 px-0" onClick={() => setSection(null)}><ArrowLeft /> {t("Alle Einstellungen")}</Button>
          <h2 className="mb-6 text-xl font-semibold">{t(selected.label)}</h2>
          {section === "brightness" && <div className="flex flex-col gap-8">
            <div className="grid grid-cols-2 gap-3"><Button variant={mode === "light" ? "secondary" : "outline"} aria-pressed={mode === "light"} className="h-14" onClick={() => setMode("light")}><Sun /> {t("Hell")}</Button><Button variant={mode === "dark" ? "secondary" : "outline"} aria-pressed={mode === "dark"} className="h-14" onClick={() => setMode("dark")}><Moon /> {t("Dunkel")}</Button></div>
            <section aria-labelledby="accent-heading" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <h3 id="accent-heading" className="text-sm font-semibold">{t("Farbakzente")}</h3>
                <Button variant="ghost" size="sm" onClick={resetTheme}><RotateCcw /> {t("Standard")}</Button>
              </div>
              <div role="radiogroup" aria-labelledby="accent-heading" className="flex flex-wrap gap-3">
                {HERO_THEMES.map(theme => { const active = theme.id === themeId; return <button key={theme.id} type="button" role="radio" aria-checked={active} onClick={() => setTheme(theme.id)} title={theme.label} className="flex flex-col items-center gap-1.5">
                  <span className={`grid h-12 w-12 place-items-center rounded-full border border-border transition-transform hover:scale-105 ${active ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : ""}`} style={{ background: mode === "dark" ? theme.softDark : theme.softLight }}>{active && <Check className="h-4 w-4 text-foreground" />}</span>
                  <span className={`text-xs ${active ? "font-semibold" : "text-muted-foreground"}`}>{theme.label}</span>
                </button>; })}
              </div>
              <Button variant="outline" className="min-h-11 justify-between" aria-pressed={backgroundsEnabled} onClick={toggleBackgrounds}>{t("Hintergrundmotive")}<span className="text-muted-foreground">{backgroundsEnabled ? t("An") : t("Aus")}</span></Button>
            </section>
          </div>}
          {section === "language" && <LanguageSettings />}
          {section === "orders" && <Button asChild className="min-h-12 w-full"><Link to="/dashboard" search={{ tab: "orders" }} onClick={() => onOpenChange(false)}>{t("Meine Bestellungen")}<ExternalLink /></Link></Button>}
          {(section === "shop" || section === "orders" || section === "security") && !user && <Button asChild><Link to="/auth" search={{ mode: "signin" }} onClick={() => onOpenChange(false)}>{t("Anmelden")}</Link></Button>}
          {user && section === "security" && <AccountSettings />}
          {user && section === "shop" && <div className="space-y-3">
            {profile?.handle && <Button asChild variant="outline" className="min-h-12 w-full justify-between"><Link to="/shop/$handle" params={{ handle: profile.handle }} onClick={() => onOpenChange(false)}>{t("Meinen Shop ansehen")}<ExternalLink /></Link></Button>}
            <Button asChild variant="outline" className="min-h-12 w-full justify-between"><Link to="/einstellungen" search={{ section: "shop" }} onClick={() => onOpenChange(false)}>{t("Shop-Profil bearbeiten")}<ChevronRight /></Link></Button>
            <Button asChild className="min-h-12 w-full justify-between"><Link to="/einstellungen" search={{ section: "studio" }} onClick={() => onOpenChange(false)}>{t("Shop-Studio")}<ChevronRight /></Link></Button>
          </div>}
        </>}
      </div>
    </SheetContent>
  </Sheet>;
}

import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Menu, Palette, Moon, Sun, FileText, Tag, Shield, Store, Ticket, Languages, Crown } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";
import { AdminPanel } from "@/components/admin/AdminPanel";
import { PRODUCT_CATEGORIES } from "@/lib/categories";
import { useI18n } from "@/lib/i18n";

const themen = [
  { label: "Website Building", cat: "website-building" },
  { label: "Design", cat: "design" },
  { label: "Video & Audio", cat: "video-audio" },
  { label: "Gaming", cat: "gaming" },
  { label: "Automationen", cat: "automationen" },
  { label: "3D-Druck & Anleitungen", cat: "3d-druck" },
];

const legal = [
  { label: "Impressum", to: "/impressum" },
  { label: "AGB", to: "/agb" },
  { label: "Datenschutz", to: "/datenschutz" },
  { label: "Widerruf", to: "/widerruf" },
  { label: "Cookies", to: "/cookies" },
];

export function BurgerMenu() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminTab, setAdminTab] = useState<"contact" | undefined>(undefined);
  const { isAdmin, isFounder } = useAuth();
  const navigate = useNavigate();
  const close = () => setOpen(false);

  useEffect(() => {
    function checkHash() {
      if (window.location.hash !== "#admin-kontakt") return;
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      if (!isAdmin) return;
      setAdminTab("contact");
      setAdminOpen(true);
    }
    checkHash();
    window.addEventListener("hashchange", checkHash);
    return () => window.removeEventListener("hashchange", checkHash);
  }, [isAdmin]);

  return (
    <>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          aria-label={t("Menü öffnen")}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-card text-brand-ink transition-colors hover:bg-brand-soft"
        >
          <Menu className="h-5 w-5" />
        </button>
      </SheetTrigger>
      <SheetContent side="left" className="w-[88vw] max-w-sm overflow-y-auto bg-surface-warm p-0">
        <SheetHeader className="border-b border-border bg-card/60 px-6 py-5">
          <SheetTitle className="font-display text-2xl font-black text-brand-ink">{t("Stöbern.")}</SheetTitle>
          <p className="text-sm text-muted-foreground">{t("Alles, was du nicht in der Topbar findest.")}</p>
        </SheetHeader>

        <Section icon={<Tag className="h-4 w-4" />} title={t("Kategorien")}>
          <div className="flex flex-wrap gap-2">
            {PRODUCT_CATEGORIES.map((c) => (
              <button
                key={c.slug}
                onClick={() => { close(); navigate({ to: "/browse", search: { cat: c.slug } as never }); }}
                className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-brand-ink transition-all hover:-translate-y-0.5 hover:border-brand hover:text-brand"
              >
                {t(c.label)}
              </button>
            ))}
          </div>
          <Link to="/kategorien" onClick={close} className="mt-3 inline-block text-xs font-semibold text-brand hover:underline">
            {t("Alle Kategorien →")}
          </Link>
        </Section>

        <Section icon={<Palette className="h-4 w-4" />} title={t("Themenwelten")}>
          <ul className="space-y-1.5">
            {themen.map((theme) => (
              <li key={theme.label}>
                <button
                  onClick={() => { close(); navigate({ to: "/browse", search: { cat: theme.cat } as never }); }}
                  className="w-full rounded-xl px-3 py-2 text-left text-sm font-medium text-brand-ink transition-colors hover:bg-brand-soft"
                >
                  {t(theme.label)}
                </button>
              </li>
            ))}
          </ul>
        </Section>

        <Section icon={<Ticket className="h-4 w-4" />} title={t("Codes einlösen")}>
          <button
            onClick={() => { close(); navigate({ to: "/redeem" }); }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-brand-ink transition-colors hover:bg-brand-soft"
          >
            <Ticket className="h-4 w-4" /> {t("Code einlösen")}
          </button>
        </Section>
        <Section icon={<Crown className="h-4 w-4" />} title={t("CreaHQ Pro")}>
          <Link to="/pro" onClick={close} className="flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-brand-ink transition-colors hover:bg-brand-soft">
            {t("Tarife vergleichen")} <span aria-hidden>→</span>
          </Link>
        </Section>

        <Section icon={<FileText className="h-4 w-4" />} title={t("Hilfe & Rechtliches")}>
          <ul className="space-y-1 text-sm">
            {legal.map((l) => (
              <li key={l.label}>
                <Link to={l.to} onClick={close} className="block rounded-lg px-3 py-1.5 text-muted-foreground hover:bg-card hover:text-brand-ink">
                  {t(l.label)}
                </Link>
              </li>
            ))}
            <li><Link to="/gebuehren" onClick={close} className="block rounded-lg px-3 py-1.5 text-muted-foreground hover:bg-card hover:text-brand-ink">{t("Gebühren")}</Link></li>
            <li><Link to="/hilfe" onClick={close} className="block rounded-lg px-3 py-1.5 text-muted-foreground hover:bg-card hover:text-brand-ink">{t("Hilfe & FAQ")}</Link></li>
            <li><Link to="/kontakt" onClick={close} className="block rounded-lg px-3 py-1.5 text-muted-foreground hover:bg-card hover:text-brand-ink">{t("Kontakt")}</Link></li>
            <li><Link to="/verkaufen/guide" onClick={close} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-muted-foreground hover:bg-card hover:text-brand-ink"><Store className="h-3.5 w-3.5" />{t("Verkäufer-Guide")}</Link></li>
          </ul>
        </Section>

        {isAdmin && (
          <Section icon={<Shield className="h-4 w-4" />} title={t(isFounder ? "Founder-Tools" : "Admin-Tools")}>
            <button
              onClick={() => { setAdminOpen(true); close(); }}
              className="w-full rounded-xl bg-gradient-to-r from-brand to-brand-ink px-4 py-3 text-left text-sm font-bold text-primary-foreground shadow-sm transition-transform hover:scale-[1.02]"
            >
              {t("Admin-Panel öffnen")}
            </button>
          </Section>
        )}
      </SheetContent>
    </Sheet>
    <AdminPanel open={adminOpen} onClose={() => { setAdminOpen(false); setAdminTab(undefined); }} initialTab={adminTab} />
    </>
  );
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-border px-6 py-5 last:border-b-0">
      <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-brand">
        {icon}
        {title}
      </div>
      {children}
    </div>
  );
}

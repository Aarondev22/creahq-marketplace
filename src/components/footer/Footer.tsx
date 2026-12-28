import { Logo } from "@/components/topbar/Logo";
import { Instagram, Twitter, Youtube, Github } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";

type Item = { label: string; to: string; search?: Record<string, string> };

const columns: { title: string; items: Item[] }[] = [
  { title: "Entdecken", items: [
    { label: "Stöbern", to: "/browse" },
    { label: "Top 20", to: "/browse", search: { q: "" } },
    { label: "Frisch da", to: "/browse", search: { q: "" } },
    { label: "Kategorien", to: "/kategorien" },
  ]},
  { title: "Verkaufen", items: [
    { label: "Shop eröffnen", to: "/auth" },
    { label: "Gebühren", to: "/gebuehren" },
    { label: "Dashboard", to: "/dashboard" },
    { label: "Verkaufs-Guide", to: "/verkaufen/guide" },
  ]},
  { title: "Hilfe", items: [
    { label: "FAQ", to: "/hilfe" },
    { label: "Kontakt", to: "/kontakt" },
  ]},
  { title: "Über", items: [
    { label: "Über CreaHQ", to: "/ueber" },
  ]},
];

const legal: Item[] = [
  { label: "Impressum", to: "/impressum" },
  { label: "AGB", to: "/agb" },
  { label: "Datenschutz", to: "/datenschutz" },
  { label: "Widerruf", to: "/widerruf" },
  { label: "Cookies", to: "/cookies" },
  { label: "Regeln", to: "/regeln" },
  { label: "Barrierefreiheit", to: "/barrierefreiheit" },
];

const socials = [
  { Icon: Instagram, href: "https://instagram.com/[creahq_placeholder]", label: "Instagram" },
  { Icon: Twitter, href: "https://x.com/[creahq_placeholder]", label: "Twitter" },
  { Icon: Youtube, href: "https://youtube.com/[creahq_placeholder]", label: "YouTube" },
  { Icon: Github, href: "https://github.com/[creahq_placeholder]", label: "GitHub" },
];

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="relative mt-20 overflow-hidden border-t border-border/70 bg-surface-warm/85 backdrop-blur">
      <span className="paint-splash -right-16 top-8 rotate-[22deg] bg-paint-cyan/15" aria-hidden="true" />
      <div className="relative mx-auto grid w-full max-w-[1920px] gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.2fr_2.5fr_1fr] lg:px-10 xl:px-12">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground sm:text-base">
            {t("CreaHQ ist der Marktplatz für Sachen, die Creator selbst gemacht haben — digital, sofort, mit Charakter.")}
          </p>
          <div className="mt-5 flex gap-2">
            {socials.map(({ Icon, href, label }) => (
              <a key={label} href={href} target="_blank" rel="noreferrer" aria-label={label} className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-brand-ink transition-colors hover:bg-brand hover:text-primary-foreground">
                <Icon className="h-4 w-4" />
              </a>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          {columns.map((col) => (
            <div key={col.title}>
              <div className="mb-3 text-sm font-bold uppercase tracking-widest text-brand">{t(col.title)}</div>
              <ul className="space-y-2">
                {col.items.map((l) => (
                  <li key={l.label}>
                    <Link to={l.to} search={l.search as never} className="text-base text-muted-foreground transition-colors hover:text-brand-ink">
                      {t(l.label)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div>
          <div className="mb-3 text-sm font-bold uppercase tracking-widest text-brand">{t("Rechtliches")}</div>
          <ul className="space-y-2">
            {legal.map((l) => (
              <li key={l.label}>
                <Link to={l.to} className="text-base text-muted-foreground transition-colors hover:text-brand-ink">
                  {t(l.label)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-border">
        <div className="mx-auto flex w-full max-w-[1920px] flex-col items-start justify-between gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:px-6 sm:text-sm lg:px-10 xl:px-12">
          <div>© {new Date().getFullYear()} CreaHQ. {t("Sorgfältig für Creator entwickelt.")}</div>
          <div>Made for Creators. Powered by Coffee.</div>
        </div>
      </div>
    </footer>
  );
}

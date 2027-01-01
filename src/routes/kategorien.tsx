import { createFileRoute, Link } from "@tanstack/react-router";
import { PageShell } from "@/components/PageShell";
import { PRODUCT_CATEGORIES } from "@/lib/categories";

export const Route = createFileRoute("/kategorien")({
  head: () => ({
    meta: [
      { title: "Kategorien — CreaHQ" },
      { name: "description", content: "Alle Kategorien auf CreaHQ im Überblick: Vorlagen, Presets, 3D-Druck, Code, Audio und mehr." },
      { property: "og:title", content: "Kategorien — CreaHQ" },
      { property: "og:description", content: "Alle Kategorien auf CreaHQ im Überblick." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <PageShell eyebrow="Stöbern" title="Alle Kategorien" lead="Klick rein. Wir filtern für dich.">
      <div className="not-prose grid grid-cols-2 gap-3 sm:grid-cols-3">
        {PRODUCT_CATEGORIES.map((c) => (
          <Link
            key={c.slug}
            to="/browse"
            search={{ cat: c.slug } as never}
            className="group flex items-center gap-3 rounded-2xl border border-border bg-card p-4 transition-all hover:-translate-y-0.5 hover:border-brand"
          >
            <span className="font-display text-sm font-bold text-brand-ink group-hover:text-brand">{c.label}</span>
          </Link>
        ))}
      </div>
    </PageShell>
  ),
});

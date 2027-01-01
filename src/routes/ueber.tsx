import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Download, Heart, Store } from "lucide-react";
import { PageShell } from "@/components/PageShell";

export const Route = createFileRoute("/ueber")({
  head: () => ({
    meta: [
      { title: "Über CreaHQ" },
      { name: "description", content: "Ein Marktplatz, auf dem unabhängige Kreative digitale Produkte anbieten und Käufer neue Ideen entdecken." },
      { property: "og:title", content: "Über CreaHQ" },
      { property: "og:description", content: "Ein Marktplatz für digitale Produkte von unabhängigen Kreativen." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <PageShell
      eyebrow="Über CreaHQ"
      title="Kreative Arbeit verdient einen guten Platz."
      lead="CreaHQ ist ein Marktplatz für digitale Produkte: ein Ort, an dem unabhängige Kreative ihre Arbeit zeigen und Menschen passende Ideen, Tools und Downloads entdecken können."
    >
      <div className="not-prose mt-8 grid gap-4 md:grid-cols-3">
        <article className="rounded-3xl border border-border bg-card p-5 sm:p-6">
          <Store className="h-6 w-6 text-brand" />
          <h2 className="mt-4 font-display text-lg font-bold text-brand-ink">Ein eigener Auftritt</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Creator bündeln ihre digitalen Produkte an einem Ort und gestalten Beschreibung, Preis und Shop selbst.</p>
        </article>
        <article className="rounded-3xl border border-border bg-card p-5 sm:p-6">
          <Download className="h-6 w-6 text-brand" />
          <h2 className="mt-4 font-display text-lg font-bold text-brand-ink">Direkt digital</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Vor dem Kauf kannst du Produktdetails und Verkäuferangaben ansehen. Gekaufte Dateien stehen digital bereit.</p>
        </article>
        <article className="rounded-3xl border border-border bg-card p-5 sm:p-6">
          <Heart className="h-6 w-6 text-brand" />
          <h2 className="mt-4 font-display text-lg font-bold text-brand-ink">Transparent einkaufen</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Gebühren und Kaufdetails sollen verständlich sein. CreaHQ stellt die Plattform bereit; der jeweilige Shop verantwortet sein Angebot.</p>
        </article>
      </div>

      <div className="not-prose mt-10 grid gap-8 rounded-3xl border border-border bg-brand-soft/35 p-5 sm:p-8 md:grid-cols-[1.1fr_0.9fr]">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-brand">Wofür CreaHQ da ist</p>
          <h2 className="mt-2 font-display text-2xl font-black text-brand-ink">Mehr entdecken. Eigenes schaffen. Direkt teilen.</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Von Vorlagen und Illustrationen bis zu Presets, Audio und digitalen Werkzeugen: Auf CreaHQ können Kreative ihre Arbeit anbieten, während Käufer neue Ressourcen für eigene Projekte finden.
          </p>
        </div>
        <div className="border-t border-border pt-5 md:border-l md:border-t-0 md:pl-7 md:pt-0">
          <h3 className="font-display text-lg font-bold text-brand-ink">So funktioniert der Marktplatz</h3>
          <ol className="mt-3 space-y-3 text-sm leading-5 text-muted-foreground">
            <li><span className="font-bold text-brand-ink">1.</span> Produkte und Shops entdecken.</li>
            <li><span className="font-bold text-brand-ink">2.</span> Angaben, Preis und Nutzungsinformationen vor dem Kauf prüfen.</li>
            <li><span className="font-bold text-brand-ink">3.</span> Über den Checkout bezahlen und digitale Inhalte abrufen.</li>
          </ol>
        </div>
      </div>

      <div className="not-prose mt-8 flex flex-wrap gap-3">
        <Link
          to="/browse"
          search={{ q: "", kind: "", cat: "", min: "", max: "", sort: "new" }}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground transition-colors hover:bg-brand/90"
        >
          Marktplatz entdecken <ArrowRight className="h-4 w-4" />
        </Link>
        <Link
          to="/gebuehren"
          className="inline-flex min-h-11 items-center rounded-full border border-border px-5 text-sm font-bold text-brand-ink transition-colors hover:border-brand hover:text-brand"
        >
          Gebühren ansehen
        </Link>
        <Link
          to="/impressum"
          className="inline-flex min-h-11 items-center rounded-full border border-border px-5 text-sm font-bold text-brand-ink transition-colors hover:border-brand hover:text-brand"
        >
          Impressum
        </Link>
        <Link
          to="/kontakt"
          className="inline-flex min-h-11 items-center rounded-full border border-border px-5 text-sm font-bold text-brand-ink transition-colors hover:border-brand hover:text-brand"
        >
          Kontakt aufnehmen
        </Link>
      </div>
    </PageShell>
  );
}

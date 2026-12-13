import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, ShieldCheck, Store } from "lucide-react";
import { PageShell } from "@/components/PageShell";

export const Route = createFileRoute("/ueber")({
  head: () => ({
    meta: [
      { title: "Über CreaHQ" },
      { name: "description", content: "Wer CreaHQ betreibt und wofür der Marktplatz steht." },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <PageShell
      eyebrow="Über CreaHQ"
      title="Ein Marktplatz für unabhängige Kreative."
      lead="CreaHQ verbindet Creator mit Menschen, die digitale Produkte und kreative Angebote entdecken und direkt bei den jeweiligen Shops kaufen möchten."
    >
      <div className="not-prose grid gap-5 md:grid-cols-3">
        <article className="rounded-3xl border border-border bg-card p-6">
          <Store className="h-6 w-6 text-brand" />
          <h2 className="mt-4 font-display text-lg font-bold text-brand-ink">Eigene Shops</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Creator präsentieren ihre Arbeit in einem eigenen Shop und gestalten Preise und Angebote selbst.</p>
        </article>
        <article className="rounded-3xl border border-border bg-card p-6">
          <BadgeCheck className="h-6 w-6 text-brand" />
          <h2 className="mt-4 font-display text-lg font-bold text-brand-ink">Klare Kosten</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Die Gebühren sind öffentlich einsehbar und werden pro Verkauf berechnet – ohne Einrichtungsgebühr.</p>
        </article>
        <article className="rounded-3xl border border-border bg-card p-6">
          <ShieldCheck className="h-6 w-6 text-brand" />
          <h2 className="mt-4 font-display text-lg font-bold text-brand-ink">Verlässliche Angaben</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Produktseiten zeigen wichtige Kaufdetails. Rechtliche Angaben gehören zum jeweiligen Verkäufer.</p>
        </article>
      </div>

      <h2>Wer hinter CreaHQ steht</h2>
      <p>
        CreaHQ wird von Aaron Petermeier betrieben. Die Plattform stellt die Marktplatz- und
        Shop-Funktionen bereit; Verkäufer verantworten ihre Angebote und sind die Vertragspartner
        beim Kauf. Betreiber- und Kontaktangaben findest du im Impressum.
      </p>

      <h2>Unser Anspruch</h2>
      <p>
        Preise, Gebühren und Verkäuferangaben sollen vor dem Kauf verständlich und leicht
        auffindbar sein. Creator erhalten eigene Shop-Seiten und Werkzeuge, um ihre Angebote
        zu präsentieren. CreaHQ wird laufend weiterentwickelt und verbessert.
      </p>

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

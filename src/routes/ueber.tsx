import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Download, Heart, Store } from "lucide-react";
import { PageShell } from "@/components/PageShell";

export const Route = createFileRoute("/ueber")({
  head: () => ({
    meta: [
      { title: "Über CreaHQ" },
      { name: "description", content: "Ein Marktplatz, auf dem unabhängige Anbieter kreative Services mit Paketen, Briefing und 10 Tagen Treuhand anbieten." },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <PageShell
      eyebrow="Über CreaHQ"
      title="Kreative Arbeit verdient einen guten Platz."
      lead="CreaHQ ist ein Marktplatz für kreative Services: ein Ort, an dem unabhängige Anbieter ihre Arbeit mit klaren Paketen, Briefing, Lieferung und Überarbeitungen anbieten und Käufer passende Unterstützung finden können."
    >
      <div className="not-prose mt-8 grid gap-4 md:grid-cols-3">
        <article className="rounded-3xl border border-border bg-card p-5 sm:p-6">
          <Store className="h-6 w-6 text-brand" />
          <h2 className="mt-4 font-display text-lg font-bold text-brand-ink">Ein eigener Auftritt</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Anbieter bündeln ihre Services an einem Ort und gestalten Pakete, Briefing-Fragen, Preise und Shop selbst.</p>
        </article>
        <article className="rounded-3xl border border-border bg-card p-5 sm:p-6">
          <Download className="h-6 w-6 text-brand" />
          <h2 className="mt-4 font-display text-lg font-bold text-brand-ink">Klare Pakete</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Vor dem Kauf siehst du Preis, Lieferzeit, Überarbeitungen und Briefing-Fragen. Nach dem Kauf startet die Lieferfrist erst mit dem Briefing.</p>
        </article>
        <article className="rounded-3xl border border-border bg-card p-5 sm:p-6">
          <Heart className="h-6 w-6 text-brand" />
          <h2 className="mt-4 font-display text-lg font-bold text-brand-ink">Transparent einkaufen</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Gebühren und Kaufdetails sind verständlich. Die Zahlung bleibt 10 Tage in Treuhand, bis du die Lieferung abnimmst oder die Frist abläuft. CreaHQ stellt die Plattform bereit; der jeweilige Shop verantwortet sein Angebot.</p>
        </article>
      </div>

      <div className="not-prose mt-10 grid gap-8 rounded-3xl border border-border bg-brand-soft/35 p-5 sm:p-8 md:grid-cols-[1.1fr_0.9fr]">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-brand">Wofür CreaHQ da ist</p>
          <h2 className="mt-2 font-display text-2xl font-black text-brand-ink">Mehr entdecken. Eigenes schaffen. Direkt teilen.</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Von Website Building und Design bis zu Video & Audio, Gaming, Automationen und 3D-Druck: Auf CreaHQ bieten Kreative ihre Services an, während Käufer Unterstützung für eigene Projekte finden.
          </p>
        </div>
        <div className="border-t border-border pt-5 md:border-l md:border-t-0 md:pl-7 md:pt-0">
          <h3 className="font-display text-lg font-bold text-brand-ink">So funktioniert der Marktplatz</h3>
          <ol className="mt-3 space-y-3 text-sm leading-5 text-muted-foreground">
            <li><span className="font-bold text-brand-ink">1.</span> Service-Angebote und Shops entdecken.</li>
            <li><span className="font-bold text-brand-ink">2.</span> Paket, Preis, Lieferzeit und Überarbeitungen vor dem Kauf prüfen.</li>
            <li><span className="font-bold text-brand-ink">3.</span> Über den Checkout bezahlen, Briefing ausfüllen und die Lieferung annehmen.</li>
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

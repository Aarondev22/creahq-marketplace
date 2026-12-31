import { createFileRoute, Link } from "@tanstack/react-router";
import { Cookie, MonitorCog, ShieldCheck } from "lucide-react";
import { PageShell } from "@/components/PageShell";

export const Route = createFileRoute("/cookies")({
  head: () => ({
    meta: [
      { title: "Cookies und Browser-Speicher — CreaHQ" },
      { name: "description", content: "Welche notwendigen Cookies und lokalen Speicherfunktionen CreaHQ verwendet." },
    ],
  }),
  component: () => (
    <PageShell eyebrow="Datenschutz" title="Cookies & Browser-Speicher" lead="Ein transparenter Überblick darüber, was dein Browser für die Nutzung von CreaHQ speichert.">
      <div className="not-prose grid gap-4 md:grid-cols-3">
        <article className="rounded-3xl border border-border bg-card p-5">
          <ShieldCheck className="h-5 w-5 text-brand" />
          <h2 className="mt-3 font-display text-base font-bold text-brand-ink">Für den Betrieb</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Anmeldung und geschützte Funktionen benötigen Sitzungsdaten. Eine kleine Cookie-Einstellung kann außerdem die Bedienung der Seitenleiste speichern.</p>
        </article>
        <article className="rounded-3xl border border-border bg-card p-5">
          <MonitorCog className="h-5 w-5 text-brand" />
          <h2 className="mt-3 font-display text-base font-bold text-brand-ink">Deine Einstellungen</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Theme, Darstellungsmodus, Sprache und Warenkorb werden teilweise lokal im Browser gespeichert, damit sie beim nächsten Besuch erhalten bleiben.</p>
        </article>
        <article className="rounded-3xl border border-border bg-card p-5">
          <Cookie className="h-5 w-5 text-brand" />
          <h2 className="mt-3 font-display text-base font-bold text-brand-ink">Keine Werbeprofile</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">CreaHQ verwendet nach aktuellem Stand keine eigenen Werbe- oder Marketing-Cookies.</p>
        </article>
      </div>

      <h2>Was wird im Browser gespeichert?</h2>
      <p>
        Für Konto- und Plattformfunktionen werden notwendige Sitzungsinformationen verarbeitet. Daneben können Einstellungen wie Sprache, Farbschema und Warenkorbinhalt in deinem Browser gespeichert werden. Diese Browserdaten helfen dabei, die Plattform nutzbar zu halten; sie sind nicht dafür gedacht, ein Werbeprofil zu erstellen.
      </p>

      <h2>Zahlungsabwicklung</h2>
      <p>
        Wenn du den Checkout öffnest, wird Stripe als Zahlungsdienst eingebunden. Dabei kann Stripe eigene technische Speicher- oder Sicherheitsmechanismen verwenden. Es gelten ergänzend die Datenschutzinformationen von Stripe und die Angaben in unserer <Link to="/datenschutz">Datenschutzerklärung</Link>.
      </p>

      <h2>Speicher löschen oder Einstellungen ändern</h2>
      <p>
        Du kannst Cookies und lokalen Speicher über die Einstellungen deines Browsers löschen. Dadurch können gespeicherte Präferenzen und dein lokaler Warenkorb verloren gehen oder du musst dich erneut anmelden. Das Löschen lokaler Daten entfernt keine Bestell- oder Kontodaten, die für die Plattform rechtmäßig aufbewahrt werden.
      </p>

      <h2>Änderungen</h2>
      <p>
        Falls CreaHQ künftig optionale Analyse- oder Marketing-Technologien einsetzt, werden diese Informationen hier aktualisiert und erforderliche Einwilligungen eingeholt.
      </p>
    </PageShell>
  ),
});

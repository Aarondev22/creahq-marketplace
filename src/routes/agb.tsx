import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PageShell } from "@/components/PageShell";
import { fetchPlatformTaxMode } from "@/lib/platform-settings.functions";
import { taxNotice } from "@/lib/tax-rules";

export const Route = createFileRoute("/agb")({
  head: () => ({
    meta: [
      { title: "AGB — CreaHQ" },
      { name: "description", content: "Allgemeine Geschäftsbedingungen des Kreativmarktplatzes CreaHQ." },
      { property: "og:title", content: "AGB — CreaHQ" },
      { property: "og:description", content: "Vermittlerrolle, digitale Produkte, Zahlungsabwicklung und Gebühren auf CreaHQ." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AgbPage,
});

function AgbPage() {
  const { data: taxMode = "kleinunternehmer" } = useQuery({
    queryKey: ["platform-tax-mode"],
    queryFn: () => fetchPlatformTaxMode(),
    staleTime: 5 * 60 * 1000,
  });
  return (
    <PageShell title="Allgemeine Geschäftsbedingungen" lead="Stand: Dezember 2026.">
      <h2>§ 1 Geltungsbereich & Rolle von CreaHQ</h2>
      <p>CreaHQ betreibt einen Online-Marktplatz für digitale Produkte und stellt Funktionen zur Präsentation, Kommunikation und Abwicklung von Käufen bereit. Soweit ein Kauf zustande kommt, wird der Vertrag über das jeweilige Produkt grundsätzlich zwischen Käufer und Verkäufer geschlossen. CreaHQ ist nicht Hersteller des angebotenen Produkts.</p>
      <h2>§ 2 Pflichten und Haftung der Verkäufer</h2>
      <p>Verkäufer sind für ihre digitalen Produkte, zutreffende Beschreibungen, erforderliche Nutzungsrechte und die Erfüllung ihrer gesetzlichen Pflichten verantwortlich. Sie dürfen nur Inhalte anbieten, zu deren Nutzung und Verkauf sie berechtigt sind. Zwingende gesetzliche Ansprüche bleiben unberührt.</p>
      <h2>§ 3 Zahlungsabwicklung & Auszahlungsstatus</h2>
      <p>Sofern der Checkout verfügbar ist, wird die Zahlung über den eingebundenen Zahlungsdienstleister abgewickelt. Das Verkäufer-Dashboard zeigt den berechneten Auszahlungsstatus und eine vorgesehene Haltefrist von zehn Tagen. Diese Statusanzeige ist keine Bestätigung einer tatsächlichen Bankauszahlung. Die tatsächliche Auszahlung ist derzeit wegen Wartungsarbeiten nicht verfügbar. Offene Vorgänge können den angezeigten Status beeinflussen.</p>
      <h2>§ 4 Gebühren</h2>
      <p>Die jeweils angezeigten Verkaufsgebühren ergeben sich aus dem gewählten Tarif und der aktuellen Verkaufsstufe; Details stehen auf der <Link to="/gebuehren">Gebührenseite</Link>. Pro kostet, sofern der Abschluss verfügbar ist, 5,49 € pro Monat und ist monatlich kündbar. Der direkte Abschluss des Pro-Abos ist derzeit wegen Wartungsarbeiten nicht verfügbar.</p>
      <p>Alle angezeigten Preise sind Brutto-Endpreise. Aktueller Steuerstatus der Plattform: {taxNotice(taxMode)}{taxMode === "regular" ? " Die gesetzliche Umsatzsteuer ist im Bruttopreis enthalten und wird herausgerechnet." : ""}</p>
      <h2>§ 5 Digitale Produkte & Widerruf</h2>
      <p>Für digitale Inhalte können besondere gesetzliche Regeln zum Widerruf gelten. Im Checkout wird eine ausdrückliche Zustimmung zum Beginn der Bereitstellung vor Ablauf der Widerrufsfrist sowie die Bestätigung über mögliche Folgen abgefragt. Einzelheiten und gesetzliche Ausnahmen findest du in den <Link to="/widerruf">Widerrufsinformationen</Link>.</p>
      <h2>§ 6 Meldungen und Streitfälle</h2>
      <p>Bei Problemen können Käufer und Verkäufer zunächst über den Chat Kontakt aufnehmen. Hinweise zu Produkten oder Shops können über die Meldefunktion eingereicht werden. CreaHQ prüft Meldungen anhand der verfügbaren Angaben und Plattformdaten; eine automatische Vorentscheidung nach einer festen 48-Stunden-Frist findet nicht statt. Gesetzliche Rechte und Beschwerdemöglichkeiten bleiben unberührt.</p>
      <h2>§ 7 Reklamationen und zusätzliche Kosten</h2>
      <p>Das veröffentlichte Gebührenmodell weist keine zusätzliche pauschale Bearbeitungsgebühr für Reklamationen aus. Maßgeblich sind die vorab angezeigten Gebühren und anwendbares Recht. Käufer und Verkäufer können zur Klärung relevante Informationen übermitteln.</p>
      <h2>§ 8 Verbotene Inhalte</h2>
      <p>Verboten sind insbesondere Fälschungen, Spam, Schadcode, Hassrede, rechtswidrige und jugendgefährdende Inhalte sowie das Umgehen der Plattform (z. B. Zahlungen außerhalb von CreaHQ). CreaHQ kann gemeldete Inhalte prüfen und nach den geltenden Regeln Maßnahmen ergreifen. Gesetzliche Ansprüche bleiben unberührt.</p>
      <h2>§ 9 Haftung von CreaHQ</h2>
      <p>CreaHQ haftet nur für Vorsatz und grobe Fahrlässigkeit sowie bei Verletzung von Leben, Körper oder Gesundheit. Für Inhalte der Nutzer haftet CreaHQ erst ab Kenntnis und nur bei unterlassener Entfernung.</p>
      <h2>§ 10 Produkt-Lebenszyklus, Pause und Löschung</h2>
      <p>
        Produkte ohne abgeschlossenen Verkauf werden nach 60 Tagen ohne Verkauf einmalig gewarnt, nach 90 Tagen pausiert und
        nach weiteren 15 Tagen zur Löschung freigegeben. Fünf Tage vor der möglichen Löschung erfolgt eine erneute Warnung.
        Verkäufer können im Dashboard widersprechen („Behalten / Reaktivieren“); dadurch wird der Timer zurückgesetzt.
        Produkte mit mindestens einem abgeschlossenen Verkauf werden nie automatisch gelöscht. Sie werden höchstens pausiert,
        damit Alt-Käufer weiter auf ihre Downloads zugreifen können und gesetzliche Aufbewahrungspflichten erfüllt bleiben.
        Endet CreaHQ Pro, wird eigener Shop-Code nicht gelöscht, sondern pausiert und erst nach 90 Tagen mit vorheriger Warnung
        zur Löschung freigegeben. Das Pro-Speicher-Add-on gilt nur bei aktivem Pro; passt der belegte Speicher nicht mehr zum
        Kontingent, werden aktive Produkte pausiert und nicht sofort gelöscht.
      </p>
      <h2>§ 11 Minderjährige Verkäufer und Auszahlungen</h2>
      <p>
        Auszahlungen sind erst ab 18 Jahren möglich. Minderjährige benötigen die Einwilligung ihrer Erziehungsberechtigten, die vor der Auszahlung nachzuweisen ist. Solange ein Nachweis fehlt, kann CreaHQ betroffene Produkte pausieren und bereits eingegangene Zahlungen einfrieren und gegebenenfalls an den Käufer zurückerstatten.
      </p>
      <h2>§ 12 Schlussbestimmungen</h2>
      <p>Es gilt deutsches Recht. Zwingende Verbraucherschutzvorschriften des Wohnsitzstaates bleiben unberührt.</p>
    </PageShell>
  );
}

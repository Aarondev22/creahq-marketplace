import { createFileRoute, Link } from "@tanstack/react-router";
import { PageShell } from "@/components/PageShell";

export const Route = createFileRoute("/barrierefreiheit")({
  head: () => ({
    meta: [
      { title: "Barrierefreiheit — CreaHQ" },
      {
        name: "description",
        content: "Informationen zur Barrierefreiheit von CreaHQ: bekannte Einschränkungen und Kontakt für Feedback.",
      },
      { property: "og:title", content: "Barrierefreiheit — CreaHQ" },
      {
        property: "og:description",
        content: "Bekannte Einschränkungen der Barrierefreiheit und Feedbackmöglichkeit bei CreaHQ.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://creahq.lovable.app/barrierefreiheit" }],
  }),
  component: () => (
    <PageShell
      eyebrow="Barrierefreiheit"
      title="Barrierefreiheit bei CreaHQ"
      lead="Wir prüfen die Website schrittweise auf Tastaturbedienbarkeit, Kontraste, klare Überschriften und verständliche Beschriftungen."
    >
      <h2>Umsetzung</h2>
      <p>
        Die Kernseiten wie Startseite, Suche, Produktseiten und Checkout nutzen semantische Überschriften, beschriftete
        Eingabefelder und sichtbare Fokus-Zustände. Die Suche ist als Combobox umgesetzt, Bild-Slider bieten Buttons für
        die Navigation, und Hero-Bilder haben feste Maße, damit Inhalte beim Laden nicht springen.
      </p>
      <p>
        Eine vollständige Vereinbarkeit mit WCAG 2.1 AA für alle Inhalte können wir derzeit nicht zusichern.
      </p>

      <h2>Bekannte Einschränkungen</h2>
      <ul>
        <li>
          Produktbeschreibungen, Bilder, Dateien und Shop-Designs werden von Verkäuferinnen und Verkäufern erstellt.
          CreaHQ kann deren Barrierefreiheit nicht vollständig prüfen. Dazu gehören fehlende Alternativtexte, unklare
          Dateiformate oder ungünstige Farbkontraste in individuellen Shop-Bereichen.
        </li>
        <li>
          Dynamische Elemente wie der Slide-Bereich auf der Startseite oder Filter-Popovers können bei
          Bildschirmleseprogrammen noch nicht in allen Situationen optimal bedienbar sein.
        </li>
        <li>Inhalte in eingebundenen externen Downloads (zum Beispiel Google Drive oder GitHub) liegen außerhalb unseres Einflussbereichs.</li>
      </ul>

      <h2>Feedback und Kontakt</h2>
      <p>
        Wenn dir eine Barriere auffällt oder du Inhalte nicht nutzen kannst, melde dich bitte über unser{" "}
        <Link to="/kontakt">Kontaktformular</Link> oder per E-Mail an{" "}
        <a href="mailto:supportcreahq@gmail.com">supportcreahq@gmail.com</a>. Beschreibe kurz die betroffene Seite, die
        ausgeführte Aktion und die genutzte Assistenztechnik. Wir prüfen deine Meldung und antworten so bald wie möglich.
      </p>
    </PageShell>
  ),
});

import { createFileRoute, Link } from "@tanstack/react-router";
import { PageShell } from "@/components/PageShell";

export const Route = createFileRoute("/barrierefreiheit")({
  head: () => ({
    meta: [
      { title: "Erklärung zur Barrierefreiheit — CreaHQ" },
      {
        name: "description",
        content: "Erklärung zur Barrierefreiheit von CreaHQ: Stand der Vereinbarkeit mit BFSG und WCAG 2.1 AA, bekannte Einschränkungen und Kontakt für Feedback.",
      },
      { property: "og:title", content: "Erklärung zur Barrierefreiheit — CreaHQ" },
      {
        property: "og:description",
        content: "Stand der Vereinbarkeit mit BFSG und WCAG 2.1 AA, bekannte Einschränkungen und Feedbackmöglichkeit.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://creahq.lovable.app/barrierefreiheit" }],
  }),
  component: () => (
    <PageShell
      eyebrow="Barrierefreiheit"
      title="Erklärung zur Barrierefreiheit"
      lead="Wie CreaHQ die Anforderungen an barrierefreie Webinhalte umsetzt und wo noch Einschränkungen bestehen."
    >
      <h2>Stand</h2>
      <p>Diese Erklärung gilt für die Website CreaHQ und wurde am 28. Dezember 2026 erstellt.</p>

      <h2>Vereinbarkeit mit den Anforderungen</h2>
      <p>
        CreaHQ orientiert sich an den Anforderungen des Barrierefreiheitsstärkungsgesetzes (BFSG) und den Web Content
        Accessibility Guidelines (WCAG) 2.1, Stufe AA. Die Kernseiten wie Startseite, Suche, Produktseiten, Checkout und
        rechtliche Informationen werden fortlaufend auf Tastaturbedienbarkeit, Kontraste, klare Überschriftenstruktur und
        verständliche Beschriftungen geprüft.
      </p>
      <p>
        Wir arbeiten daran, bestehende Lücken zu schließen. Eine vollständige Vereinbarkeit mit WCAG 2.1 AA für alle
        Inhalte können wir derzeit nicht zusichern.
      </p>

      <h2>Bekannte Einschränkungen</h2>
      <ul>
        <li>
          Produktbeschreibungen, Bilder, Dateien und Shop-Designs werden von Verkäuferinnen und Verkäufern erstellt.
          CreaHQ kann deren Barrierefreiheit nicht vollständig prüfen. Dazu gehören fehlende Alternativtexte, unklare
          Dateiformate oder ungünstige Farbkontraste in individuellen Shop-Bereichen.
        </li>
        <li>
          Einzelne dynamische Elemente wie der Slide-Bereich auf der Startseite oder Filter-Popovers können bei
          Bildschirmleseprogrammen noch nicht in allen Situationen optimal bedienbar sein.
        </li>
        <li>Inhalte in eingebundenen externen Downloads (zum Beispiel Google Drive oder GitHub) liegen außerhalb unseres Einflussbereichs.</li>
      </ul>

      <h2>Feedback und Kontakt</h2>
      <p>
        Wenn dir eine Barriere auffällt oder du Inhalte nicht nutzen kannst, melde dich bitte über unser{" "}
        <Link to="/kontakt">Kontaktformular</Link> oder per E-Mail an{" "}
        <a href="mailto:supportcreahq@gmail.com">supportcreahq@gmail.com</a>. Beschreibe kurz die betroffene Seite, die
        ausgeführte Aktion und die genutzte Assistenztechnik. Wir prüfen deine Meldung und antworten in der Regel
        innerhalb von zehn Werktagen.
      </p>
      <p>
        Falls du eine Antwort nicht zufriedenstellend findest, kannst du dich an die zuständige Marktüberwachungsstelle
        für Barrierefreiheit wenden. Weitere Informationen dazu findest du beim Bundesministerium für Arbeit und
        Soziales.
      </p>

      <h2>Durchsetzungsverfahren</h2>
      <p>
        Für Streitigkeiten im Zusammenhang mit der Barrierefreiheit steht die Schlichtungsstelle nach dem
        Behindertengleichstellungsgesetz (BGG) zur Verfügung. CreaHQ ist nicht verpflichtet, an einem solchen Verfahren
        teilzunehmen, nimmt aber Anliegen zur Barrierefreiheit ernst und bearbeitet sie direkt.
      </p>
    </PageShell>
  ),
});

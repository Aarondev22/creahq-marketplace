import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "@/components/PageShell";

export const Route = createFileRoute("/widerruf")({
  head: () => ({
    meta: [
      { title: "Widerruf — CreaHQ" },
      {
        name: "description",
        content: "Informationen zum Widerrufsrecht und Muster-Widerrufsformular.",
      },
      { property: "og:title", content: "Widerruf — CreaHQ" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: () => (
    <PageShell
      title="Widerrufsbelehrung"
      lead="Informationen zu Dienstleistungen, vorzeitigem Leistungsbeginn und Widerruf bei Bestellungen auf CreaHQ."
    >
      <h2>Widerrufsrecht</h2>
      <p>
        Verbraucher:innen haben bei einem Fernabsatzvertrag grundsätzlich das Recht, binnen vierzehn
        Tagen ohne Angabe von Gründen den Vertrag zu widerrufen. Die Widerrufsfrist beginnt bei
        Waren mit dem Erhalt der Ware und bei Dienstleistungen beziehungsweise digitalen Inhalten
        nach den gesetzlichen Vorschriften.
      </p>
      <p>
        Um das Widerrufsrecht auszuüben, musst du den Verkäufer mit einer eindeutigen Erklärung über
        deinen Entschluss informieren. Die Kontaktdaten findest du auf der Produktseite und in
        deiner Bestellbestätigung. CreaHQ ist die Plattform und nicht automatisch dein Vertragspartner.
        Zur Fristwahrung genügt die rechtzeitige Absendung der Erklärung.
      </p>
      <h2>Dienstleistungen & vorzeitiger Leistungsbeginn</h2>
      <p>
        Bei einem Vertrag über eine Dienstleistung kann das Widerrufsrecht vorzeitig erlöschen, wenn
        der Verkäufer die Leistung vollständig erbracht hat und mit der Ausführung erst begonnen hat,
        nachdem du ausdrücklich zugestimmt hast, dass vor Ablauf der Widerrufsfrist begonnen wird,
        und du bestätigt hast, dass du dadurch dein Widerrufsrecht verlierst. Im Checkout wird deine
        ausdrückliche Zustimmung zum vorzeitigen Leistungsbeginn abgefragt. Die gesetzlichen
        Voraussetzungen müssen wirksam erfüllt und dokumentiert werden (§ 356 Abs. 4 BGB).
      </p>
      <h2>Individuell angefertigte Leistungen</h2>
      <p>
        Bei Waren oder Dienstleistungen, die nach Kundenspezifikation individuell angefertigt oder
        eindeutig auf die persönlichen Bedürfnisse zugeschnitten sind, kann das Widerrufsrecht nach
        § 312g Abs. 2 BGB ausgeschlossen sein. Ob das im Einzelfall zutrifft, hängt vom gebuchten
        Service-Paket und der Briefing-Vereinbarung ab. Gesetzliche Rechte bei Mängeln bleiben unberührt.
      </p>
      <h2>Hinweis zu Auszahlungen an Verkäufer</h2>
      <p>
        Auszahlungen an Verkäufer sind erst ab 18 Jahren oder mit Einwilligung der
        Erziehungsberechtigten möglich. Ohne Nachweis werden Produkte pausiert und offene Zahlungen
        gegebenenfalls erstattet. Dieser Hinweis betrifft das Verhältnis zwischen CreaHQ und
        Verkäufern; dein Widerrufsrecht als Käufer bleibt unberührt.
      </p>
      <h2>Folgen des Widerrufs</h2>
      <p>
        Im Falle eines Widerrufs werden Zahlungen nach Maßgabe der gesetzlichen Bestimmungen
        zurückerstattet. Bei Waren kann der Verkäufer die Rückzahlung bis zum Erhalt der Ware oder
        bis zum Nachweis der Rücksendung zurückhalten. Für einen möglichen Wertersatz bei
        Dienstleistungen gelten die gesetzlichen Voraussetzungen.
      </p>
      <h2>Muster-Widerrufsformular</h2>
      <p>
        Wenn du den Vertrag widerrufen möchtest, kannst du dieses Formular ausfüllen und an den
        Verkäufer senden, bei dem du bestellt hast. Es ist nicht an CreaHQ zu senden.
      </p>
      <div className="rounded-2xl border border-border bg-card p-5">
        <p>
          An den jeweiligen Verkäufer:
          <br />
          Name/Firma:
          <br />
          Anschrift:
          <br />
          E-Mail:
        </p>
        <p className="mt-3">
          Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über den Kauf
          der folgenden Waren (*) / die Erbringung der folgenden Dienstleistung (*) / die
          Bereitstellung der folgenden digitalen Inhalte (*):
        </p>
        <p className="mt-3">
          Bestellt am (*) / erhalten am (*):
          <br />
          Name des/der Verbraucher(s):
          <br />
          Anschrift des/der Verbraucher(s):
          <br />
          Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier):
          <br />
          Datum:
        </p>
        <p className="mt-3 text-xs text-muted-foreground">(*) Unzutreffendes streichen.</p>
      </div>
    </PageShell>
  ),
});

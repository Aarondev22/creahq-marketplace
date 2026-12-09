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
      lead="Informationen für Verbraucher:innen zu Bestellungen bei Verkäufern auf CreaHQ."
    >
      <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        CreaHQ vermittelt Bestellungen; dein Vertragspartner ist der jeweilige Verkäufer. Diese
        Vorlage muss vor dem Livegang anhand des konkreten Geschäftsmodells rechtlich geprüft und
        vervollständigt werden.
      </p>
      <h2>Widerrufsrecht</h2>
      <p>
        Verbraucher:innen haben bei einem Fernabsatzvertrag grundsätzlich das Recht, binnen vierzehn
        Tagen ohne Angabe von Gründen den Vertrag zu widerrufen. Die Widerrufsfrist beginnt bei
        Waren mit dem Erhalt der Ware und bei Dienstleistungen beziehungsweise digitalen Inhalten
        nach den gesetzlichen Vorschriften.
      </p>
      <p>
        Um das Widerrufsrecht auszuüben, musst du den Verkäufer mit einer eindeutigen Erklärung über
        deinen Entschluss informieren. Die Kontaktdaten des Verkäufers findest du in den Angebots-
        und Bestellinformationen. Zur Fristwahrung genügt die rechtzeitige Absendung der Erklärung.
      </p>
      <h2>Vorzeitiges Erlöschen bei digitalen Inhalten</h2>
      <p>
        Bei einem Vertrag über nicht auf einem körperlichen Datenträger befindliche digitale Inhalte
        kann das Widerrufsrecht vorzeitig erlöschen, wenn der Verkäufer mit der Vertragserfüllung
        beginnt, nachdem du ausdrücklich zugestimmt hast, dass vor Ablauf der Widerrufsfrist
        begonnen wird, und du bestätigt hast, dass du dadurch dein Widerrufsrecht verlierst. Die
        gesetzlichen Voraussetzungen müssen im Bestellablauf wirksam erfüllt und dokumentiert werden
        (§ 356 Abs. 5 BGB).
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
        Wenn du den Vertrag widerrufen willst, kannst du dieses Formular verwenden und an den
        jeweiligen Verkäufer senden:
      </p>
      <div className="rounded-2xl border border-border bg-card p-5">
        <p>
          An [Name/Firma des Verkäufers], [Anschrift des Verkäufers], [E-Mail-Adresse des
          Verkäufers]:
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

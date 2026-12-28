import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "@/components/PageShell";

export const Route = createFileRoute("/datenschutz")({
  head: () => ({
    meta: [
      { title: "Datenschutz — CreaHQ" },
      { name: "description", content: "Informationen zur Verarbeitung personenbezogener Daten auf CreaHQ." },
      { property: "og:title", content: "Datenschutz — CreaHQ" },
      { property: "og:description", content: "Informationen zur Verarbeitung personenbezogener Daten auf CreaHQ." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://creahq.lovable.app/datenschutz" }],
  }),
  component: () => (
    <PageShell title="Datenschutzerklärung" lead="Informationen zur Verarbeitung personenbezogener Daten auf CreaHQ.">
      <h2>1. Verantwortliche Stelle</h2>
      <p><strong>Aaron Petermeier</strong><br />Falkenweg 6<br />89284 Pfaffenhofen an der Roth<br />Deutschland<br />E-Mail: <strong>supportcreahq@gmail.com</strong></p>
      <h2>2. Erhebung und Speicherung</h2>
      <p>Bei Registrierung verarbeiten wir mindestens E-Mail-Adresse, Profilinformationen, Anzeigename, Rollenstatus und Sicherheitsdaten. Beim Verkauf speichern wir Produktbeschreibungen, Bilder, Download-Dateien und Transaktionsdaten. Beim Einkauf verarbeiten wir Bestell-, Zahlungs- und Downloadinformationen.</p>
      <p>Bei der Nutzung der Plattform können außerdem technische Verbindungsdaten wie IP-Adresse, Zeitpunkt, aufgerufene Seiten und Geräteinformationen anfallen. Nachrichten, Supportanfragen, Bewertungen und Meldungen werden verarbeitet, soweit sie von dir bereitgestellt oder zur Durchführung und Absicherung des Marktplatzes benötigt werden.</p>
      <p>Wir nutzen diese Daten, um Nutzerkonten und Shops bereitzustellen, Angebote auffindbar zu machen, Bestellungen abzuwickeln, Kommunikation zu ermöglichen, Missbrauch zu verhindern und gesetzliche Pflichten zu erfüllen. Öffentlich sichtbare Profil- und Angebotsangaben sind für andere Nutzer:innen einsehbar.</p>
      <h2>3. Zahlungen</h2>
      <p>Zahlungen werden über Stripe abgewickelt. CreaHQ übermittelt dafür die für die Zahlungsabwicklung erforderlichen Daten wie Bestellbetrag, Währung, E-Mail-Adresse und Zahlungsdaten an Stripe. Stripe verarbeitet diese Daten in eigener Verantwortung für die Zahlungsabwicklung. Weitere Informationen finden sich in der Datenschutzerklärung von Stripe.</p>
      <h2>4. Digitale Inhalte und Download-Logging</h2>
      <p>Für Downloads protokollieren wir technisch notwendige Ereignisse wie Auftragszuordnung, Signaturprüfung, Zeitpunkt und Abrufstatus. Das dient dem Käuferschutz, der Betrugsprävention und der Beweissicherung.</p>
      <h2>5. Hosting, Datenbank, Auth, CDN und Speicher</h2>
      <p>Die Plattform wird über Lovable Cloud mit einer PostgreSQL-Datenbank von Supabase (einschließlich Authentifizierung und Sitzungsverwaltung) bereitgestellt und über Cloudflare als Content Delivery Network ausgeliefert. Dabei können IP-Adressen, Anfragezeitpunkte, Geräteinformationen und weitere technische Metadaten verarbeitet werden.</p>
      <p>Für Dateiuploads und Produktdateien nutzen wir optionalen Dateispeicher bei Cloudflare (Cloudflare R2 beziehungsweise vergleichbaren Speicher). Hochgeladene Dateien werden dort gespeichert und für den Download ausgeliefert. Soweit für die Anmeldung oder das Zurücksetzen des Passworts E-Mails erforderlich sind, nutzen wir einen transaktionalen E-Mail-Versanddienst; dabei werden E-Mail-Adresse und Inhalt der jeweiligen Mitteilung verarbeitet.</p>
      <p>Diese Dienstleister verarbeiten Daten nur nach unseren Weisungen und auf Grundlage der jeweils erforderlichen vertraglichen und gesetzlichen Grundlagen.</p>
      <h2>6. Optionale externe Download-Links</h2>
      <p>Verkäufer:innen können Produkte optional über externe Download-Links auf Google Drive oder GitHub anbieten. Ein solcher Link wird erst geöffnet, wenn du als Käufer:in ihn bewusst anklickst. Mit dem Aufruf werden technische Daten wie deine IP-Adresse an den jeweiligen Anbieter übermittelt. Für die Verarbeitung dort gelten die Datenschutzbestimmungen des Anbieters (Google oder GitHub).</p>
      <h2>7. Rechtsgrundlagen und Speicherdauer</h2>
      <p>Die Verarbeitung erfolgt je nach Zweck insbesondere zur Vertragserfüllung und für vorvertragliche Maßnahmen (Art. 6 Abs. 1 lit. b DSGVO), zur Erfüllung gesetzlicher Pflichten (lit. c), aufgrund berechtigter Interessen an einem sicheren und funktionsfähigen Marktplatz (lit. f) oder auf Grundlage deiner Einwilligung (lit. a). Daten werden nur solange gespeichert, wie dies für den jeweiligen Zweck, Beweissicherung, gesetzliche Aufbewahrungsfristen oder Sicherheitszwecke erforderlich ist.</p>
      <p>Nach Wegfall des jeweiligen Zwecks werden Daten gelöscht oder eingeschränkt, soweit keine gesetzlichen Aufbewahrungspflichten oder überwiegenden berechtigten Gründe entgegenstehen. Die konkreten Fristen hängen von der jeweiligen Datenart und dem Sachverhalt ab.</p>
      <h2>8. Empfänger und Drittlandtransfer</h2>
      <p>Daten werden nur an notwendige Dienstleister wie Hosting, Datenbank-, Zahlungs-, E-Mail- und CDN-Anbieter weitergegeben. Soweit Drittlandübermittlungen stattfinden, erfolgen diese auf Grundlage eines Angemessenheitsbeschlusses oder geeigneter Garantien wie EU-Standardvertragsklauseln.</p>
      <h2>9. Ihre Rechte</h2>
      <p>Du hast nach Art. 15–21 DSGVO insbesondere Rechte auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch gegen Verarbeitungen auf Grundlage berechtigter Interessen. Eine erteilte Einwilligung kannst du jederzeit mit Wirkung für die Zukunft widerrufen. Außerdem besteht ein Beschwerderecht bei einer Datenschutzaufsichtsbehörde.</p>
      <h2>10. Kontakt</h2>
      <p>Für Datenschutzanfragen schreib an <strong>supportcreahq@gmail.com</strong> oder postalisch an Aaron Petermeier, Falkenweg 6, 89284 Pfaffenhofen an der Roth, Deutschland.</p>
      <p>Hinweise zur Barrierefreiheit dieser Website findest du in der <a href="/barrierefreiheit">Erklärung zur Barrierefreiheit</a>.</p>
    </PageShell>
  ),
});

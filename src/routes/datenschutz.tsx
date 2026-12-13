import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "@/components/PageShell";

export const Route = createFileRoute("/datenschutz")({
  head: () => ({ meta: [{ title: "Datenschutz — CreaHQ" }] }),
  component: () => (
    <PageShell title="Datenschutzerklärung" lead="Informationen zur Verarbeitung personenbezogener Daten auf CreaHQ.">
      <h2>1. Verantwortliche Stelle</h2>
      <p><strong>Aaron Petermeier</strong><br />Falkenberg 6<br />89284 Pfaffenhofen an der Roth<br />Deutschland<br />E-Mail: <strong>supportcreahq@gmail.com</strong><br />Telefon: +49 163 9187635</p>
      <h2>2. Erhebung und Speicherung</h2>
      <p>Bei Registrierung verarbeiten wir mindestens E-Mail-Adresse, Profilinformationen, Anzeigename, Rollenstatus und Sicherheitsdaten. Beim Verkauf speichern wir Produktbeschreibungen, Bilder, Download-Dateien und Transaktionsdaten. Beim Einkauf verarbeiten wir Bestell-, Versand- und Downloadinformationen.</p>
      <p>Bei der Nutzung der Plattform können außerdem technische Verbindungsdaten wie IP-Adresse, Zeitpunkt, aufgerufene Seiten und Geräteinformationen anfallen. Nachrichten, Supportanfragen, Bewertungen und Meldungen werden verarbeitet, soweit sie von dir bereitgestellt oder zur Durchführung und Absicherung des Marktplatzes benötigt werden.</p>
      <p>Wir nutzen diese Daten, um Nutzerkonten und Shops bereitzustellen, Angebote auffindbar zu machen, Bestellungen abzuwickeln, Kommunikation zu ermöglichen, Missbrauch zu verhindern und gesetzliche Pflichten zu erfüllen. Öffentlich sichtbare Profil- und Angebotsangaben sind für andere Nutzer:innen einsehbar.</p>
      <h2>3. Zahlungen</h2>
      <p>Zahlungen werden über Stripe abgewickelt. CreaHQ übermittelt dafür die für die Zahlungsabwicklung erforderlichen Daten an Stripe. Weitere Informationen finden sich in der Datenschutzerklärung des jeweiligen Zahlungsdienstleisters.</p>
      <h2>4. Digitale Inhalte und Download-Logging</h2>
      <p>Für Downloads protokollieren wir technisch notwendige Ereignisse wie Auftragszuordnung, Signaturprüfung, Zeitpunkt und Abrufstatus. Das dient dem Käuferschutz, der Betrugsprävention und der Beweissicherung.</p>
      <h2>5. Hosting und CDN</h2>
      <p>Die Plattform wird über Lovable Cloud, Supabase/PostgreSQL und technische Content Delivery-/Hosting-Dienste bereitgestellt. Dabei kann Cloudflare als CDN eingesetzt werden. Dabei können IP-Adressen, Request-Zeitpunkte und technische Metadaten verarbeitet werden.</p>
      <h2>6. Rechtsgrundlagen und Speicherdauer</h2>
      <p>Die Verarbeitung erfolgt je nach Zweck insbesondere zur Vertragserfüllung und für vorvertragliche Maßnahmen (Art. 6 Abs. 1 lit. b DSGVO), zur Erfüllung gesetzlicher Pflichten (lit. c), aufgrund berechtigter Interessen an einem sicheren und funktionsfähigen Marktplatz (lit. f) oder auf Grundlage deiner Einwilligung (lit. a). Daten werden nur solange gespeichert, wie dies für den jeweiligen Zweck, Beweissicherung, gesetzliche Aufbewahrungsfristen oder Sicherheitszwecke erforderlich ist.</p>
      <p>Nach Wegfall des jeweiligen Zwecks werden Daten gelöscht oder eingeschränkt, soweit keine gesetzlichen Aufbewahrungspflichten oder überwiegenden berechtigten Gründe entgegenstehen. Die konkreten Fristen hängen von der jeweiligen Datenart und dem Sachverhalt ab.</p>
      <h2>7. Empfänger und Drittlandtransfer</h2>
      <p>Daten werden nur an notwendige Dienstleister wie Hosting, Datenbank-, Zahlungs- und CDN-Anbieter weitergegeben. Soweit Drittlandübermittlungen stattfinden, erfolgen diese auf Grundlage eines Angemessenheitsbeschlusses oder geeigneter Garantien wie EU-Standardvertragsklauseln.</p>
      <h2>8. Ihre Rechte</h2>
      <p>Du hast nach Art. 15–21 DSGVO insbesondere Rechte auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch gegen Verarbeitungen auf Grundlage berechtigter Interessen. Eine erteilte Einwilligung kannst du jederzeit mit Wirkung für die Zukunft widerrufen. Außerdem besteht ein Beschwerderecht bei einer Datenschutzaufsichtsbehörde.</p>
      <h2>9. Kontakt</h2>
      <p>Für Datenschutzanfragen wenden Sie sich an <strong>supportcreahq@gmail.com</strong> oder postalisch an Aaron Petermeier, Falkenberg 6, 89284 Pfaffenhofen an der Roth, Deutschland. Telefon: +49 163 9187635.</p>
    </PageShell>
  ),
});

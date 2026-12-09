import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "@/components/PageShell";

export const Route = createFileRoute("/datenschutz")({
  head: () => ({ meta: [{ title: "Datenschutz — CreaHQ" }] }),
  component: () => (
    <PageShell title="Datenschutzerklärung" lead="Informationen zur Verarbeitung personenbezogener Daten auf CreaHQ.">
      <h2>1. Verantwortliche Stelle</h2>
      <p><strong>[Name/Firma]</strong><br />[Anschrift]<br />E-Mail: <strong>[E-Mail]</strong></p>
      <h2>2. Erhebung und Speicherung</h2>
      <p>Bei Registrierung verarbeiten wir mindestens E-Mail-Adresse, Profilinformationen, Anzeigename, Rollenstatus und Sicherheitsdaten. Beim Verkauf speichern wir Produktbeschreibungen, Bilder, Download-Dateien und Transaktionsdaten. Beim Einkauf verarbeiten wir Bestell-, Versand- und Downloadinformationen.</p>
      <h2>3. Zahlungen</h2>
      <p>Zahlungen werden über Stripe abgewickelt. CreaHQ übermittelt dafür die für die Zahlungsabwicklung erforderlichen Daten an Stripe. Weitere Informationen finden sich in der Datenschutzerklärung des jeweiligen Zahlungsdienstleisters.</p>
      <h2>4. Digitale Inhalte und Download-Logging</h2>
      <p>Für Downloads protokollieren wir technisch notwendige Ereignisse wie Auftragszuordnung, Signaturprüfung, Zeitpunkt und Abrufstatus. Das dient dem Käuferschutz, der Betrugsprävention und der Beweissicherung.</p>
      <h2>5. Hosting und CDN</h2>
      <p>Die Plattform wird über Lovable Cloud, Supabase/PostgreSQL und technische Content Delivery-/Hosting-Dienste bereitgestellt. Dabei kann Cloudflare als CDN eingesetzt werden. Dabei können IP-Adressen, Request-Zeitpunkte und technische Metadaten verarbeitet werden.</p>
      <h2>6. Rechtsgrundlagen und Speicherdauer</h2>
      <p>Die Verarbeitung erfolgt insbesondere zur Vertragserfüllung, zur Wahrung berechtigter Interessen, zur Erfüllung gesetzlicher Pflichten und auf Grundlage Ihrer Einwilligung. Daten werden nur solange gespeichert wie dies für Vertrag, Beweissicherung, gesetzliche Fristen oder Sicherheitszwecke erforderlich ist.</p>
      <h2>7. Empfänger und Drittlandtransfer</h2>
      <p>Daten werden nur an notwendige Dienstleister wie Hosting, Datenbank-, Zahlungs- und CDN-Anbieter weitergegeben. Soweit Drittlandübermittlungen stattfinden, erfolgen diese auf Grundlage eines Angemessenheitsbeschlusses oder geeigneter Garantien wie EU-Standardvertragsklauseln.</p>
      <h2>8. Ihre Rechte</h2>
      <p>Sie haben nach Art. 15–21 DSGVO insbesondere Rechte auf Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit und Widerspruch. Außerdem besteht ein Beschwerderecht bei einer Datenschutzaufsichtsbehörde.</p>
      <h2>9. Kontakt</h2>
      <p>Für Datenschutzanfragen wenden Sie sich an <strong>[E-Mail]</strong>.</p>
    </PageShell>
  ),
});

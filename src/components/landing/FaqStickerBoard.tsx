import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link } from "@tanstack/react-router";
import {
  BUYER_PROTECTION_FIXED_CENTS,
  BUYER_PROTECTION_PERCENT,
  FEES,
  MIN_FEE_CENTS,
  PRO_MIN_FEE_CENTS,
} from "@/lib/fees";
import { PRO_MONTHLY_PRICE_LABEL } from "@/lib/tax-rules";

const euro = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;

const topics = [
  {
    id: "buyers",
    label: "Für Käufer",
    questions: [
      ["Was finde ich auf CreaHQ?", "Design Service von echten Anbietern: Website Building, Design, Video & Audio, Gaming, Automationen und 3D-Druck bzw. Anleitungen – jeweils mit Paketen, Briefing, Lieferzeit und Überarbeitungen."],
      ["Wie läuft ein Service-Auftrag ab?", "Du wählst ein Paket, bezahlst über CreaHQ und beantwortest danach das Briefing. Erst mit dem Briefing startet die Lieferfrist. Der Anbieter liefert, du kannst Überarbeitungen anfragen und die Leistung abnehmen."],
      ["Wie bezahle ich?", "Der Checkout wird über Stripe abgewickelt. Die CreaHQ-Schutzgebühr (3,2 % + 0,30 €) kommt auf den Kaufpreis drauf, bei aktivem CreaHQ Pro 0 €. Welche Zahlungsmethoden verfügbar sind, siehst du beim Bezahlen."],
      ["Was passiert bei Problemen mit der Lieferung?", "Schreibe dem Anbieter über den Chat und beschreibe das Problem. Wenn ihr keine Lösung findet, kannst du den Vorgang über deinen Auftrag melden."],
      ["Wie lange ist mein Geld gesichert?", "Die Zahlung bleibt 10 Tage in Treuhand. Nach deiner Abnahme oder Ablauf der Frist wird der Auftrag abgeschlossen und der Betrag dem Anbieter zugeordnet."],
      ["Wie funktioniert der Käuferschutz?", "Die CreaHQ-Schutzgebühr wird im Checkout zusätzlich zum Kaufpreis berechnet. Bei aktivem CreaHQ Pro beträgt sie 0 €. Sie ersetzt nicht deine gesetzlichen Rechte."],
      ["Kann ich einen Service widerrufen?", "Bei Dienstleistungen gelten besondere Widerrufsregeln. Im Checkout bestätigst du den vorzeitigen Leistungsbeginn. Individuell angefertigte Leistungen können vom Widerruf ausgenommen sein. Lies dazu die Widerrufsinformationen."],
    ],
  },
  {
    id: "sellers",
    label: "Für Verkäufer",
    questions: [
      ["Was kostet mein Shop?", `Free kostet 0 € im Monat: ${FEES.digitalStartPct} % Provision + ${euro(FEES.freeFixedCents)} Festanteil je Verkauf, mindestens ${euro(MIN_FEE_CENTS)}. Pro kostet ${PRO_MONTHLY_PRICE_LABEL} im Monat: ${FEES.proDigitalStartPct} % + ${euro(FEES.proFixedCents)}, mindestens ${euro(PRO_MIN_FEE_CENTS)}. Je ${FEES.tierSize} bezahlte Verkäufe im Monat sinkt die Provision um ${FEES.reductionPerTier} Prozentpunkt – bis ${FEES.digitalFloorPct} % (Free) bzw. ${FEES.proFloorPct} % (Pro). Am Monatsanfang beginnt die Stufe neu. Die CreaHQ-Schutzgebühr (${String(BUYER_PROTECTION_PERCENT).replace(".", ",")} % + ${euro(BUYER_PROTECTION_FIXED_CENTS)}) zahlt der Käufer, bei Pro 0 €. Service-Pakete starten ab 1,00 €.`],
      ["Welche Services kann ich anbieten?", "CreaHQ ist auf Design Service ausgerichtet. Lege ein bis drei Pakete (Basic, Standard, Premium) mit Preis, Lieferzeit und Überarbeitungen an und ergänze Briefing-Fragen, die der Käufer nach dem Kauf beantwortet."],
      ["Warum brauche ich rechtliche Angaben für meinen Shop?", "Vor der Veröffentlichung verlangt CreaHQ Impressumsangaben für den Shop. Hinterlege die erforderlichen Informationen in deinen Einstellungen oder direkt beim Erstellen des ersten Service-Angebots."],
      ["Wie finde ich heraus, welche Gebühren anfallen?", "Die Gebühren hängen von deinem Tarif und deiner aktuellen Verkaufsstufe ab. Die Übersicht enthält Beispiele und Mindestgebühren; dein Dashboard zeigt Verkäufe und Auszahlungsstatus."],
      ["Was bietet Pro?", `Pro kostet ${PRO_MONTHLY_PRICE_LABEL} im Monat und senkt die Provision auf 10 % + 0,30 € (mindestens 0,50 €) und bis auf 5 %. Dazu kommen 0 € CreaHQ-Schutzgebühr für dich als Käufer, 20 GB Speicher, bis zu 50 Service-Angebote und Pro Spotlight. Außerdem HTML/CSS-Editor und Shop-Designs. Der direkte Abo-Abschluss ist derzeit wegen Wartungsarbeiten nicht verfügbar; vorhandene Aktionscodes kannst du weiterhin einlösen.`],
      ["Wie kann ich mein Service-Angebot besser präsentieren?", "Nutze einen konkreten Titel, klare Vorschaubilder, beschreibe die Pakete und Briefing-Fragen und teile deinen Shop-Link über deine eigenen Kanäle."],
    ],
  },
  {
    id: "safety",
    label: "Sicherheit & Auszahlung",
    questions: [
      ["Sind alle Dateien garantiert sicher?", "Kein technischer Check kann jedes Risiko ausschließen. Öffne keine verdächtigen Dateien und melde auffällige Angebote über die Meldefunktion."],
      ["Was bedeutet ein verifizierter Creator?", "Das Verifizierungszeichen weist auf einen geprüften Profilstatus hin. Es ist keine Garantie für jeden einzelnen Design Service, dessen Kompatibilität oder eine bestimmte Kaufentscheidung."],
      ["Wie funktioniert die Auszahlung?", "Auszahlungen sind erst ab 18 Jahren oder mit Einwilligung der Erziehungsberechtigten möglich. Beim Aktivieren der Auszahlung bestätigst du das. Im Dashboard siehst du den Status und die 10-tägige Treuhandfrist. Eine tatsächliche Auszahlung ist derzeit wegen Wartungsarbeiten nicht verfügbar."],
      ["Was passiert ohne 18+-Nachweis?", "Ohne Bestätigung werden Design Services pausiert. Offene Zahlungen können je nach Status erstattet werden."],
      ["Was mache ich bei einem Problem mit einem Kauf?", "Kontaktiere zuerst den Verkäufer und beschreibe das Problem nachvollziehbar. Bleibt es ungelöst, nutze die Meldemöglichkeit bei deiner Bestellung. Eine technische Prüfung ersetzt keine gesetzlichen Ansprüche."],
      ["Wie melde ich ein Angebot oder Profil?", "Nutze die Meldefunktion auf der jeweiligen Design-Service- oder Shopseite und gib den Grund möglichst konkret an. So kann das Team den Hinweis prüfen."],
    ],
  },
];

export function FaqStickerBoard() {
  return (
    <section aria-labelledby="faq-heading" className="relative overflow-hidden border-y border-brand/20 bg-brand-soft/40 py-14 sm:py-20">
      <div className="mx-auto w-full max-w-[1920px] px-4 sm:px-6 lg:px-10 xl:px-12">
        <span className="inline-flex rounded-full bg-brand px-3 py-1 text-xs font-bold text-primary-foreground sm:px-4 sm:py-1.5 sm:text-sm">CreaHQ · Gut zu wissen</span>
        <h2 id="faq-heading" className="mt-3 font-display text-2xl font-bold text-brand-ink sm:text-3xl lg:text-4xl">Fragen & Antworten</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">Antworten zu Service-Paketen, Briefing, Lieferung, Überarbeitung, Abnahme, Treuhand und Auszahlung.</p>
        <Tabs defaultValue="buyers" className="mt-8">
          <TabsList className="no-scrollbar h-auto w-full max-w-full touch-pan-x justify-start gap-1 overflow-x-auto rounded-full border border-brand/20 bg-card p-1 sm:w-auto">
            {topics.map((topic) => (
              <TabsTrigger key={topic.id} value={topic.id} className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-3 text-sm font-bold data-[state=active]:bg-brand data-[state=active]:text-primary-foreground sm:px-5 sm:text-base">
                {topic.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {topics.map((topic) => (
            <TabsContent key={topic.id} value={topic.id} className="mt-6">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {topic.questions.map(([question, answer]) => (
                  <article key={question} className="rounded-3xl border border-brand/20 bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-brand/50 sm:p-5">
                    <h3 className="font-display text-base font-bold leading-snug text-brand-ink sm:text-lg">{question}</h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{answer}</p>
                  </article>
                ))}
              </div>
            </TabsContent>
          ))}
        </Tabs>
        <div className="mt-8 flex flex-wrap gap-6 text-base">
          <Link to="/gebuehren" className="font-medium text-foreground underline underline-offset-4">Gebührenübersicht</Link>
          <Link to="/kontakt" className="font-medium text-foreground underline underline-offset-4">Kontakt</Link>
        </div>
      </div>
    </section>
  );
}

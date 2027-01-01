import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link } from "@tanstack/react-router";
import {
  BUYER_PROTECTION_FIXED_CENTS,
  BUYER_PROTECTION_PERCENT,
  FEES,
  MIN_FEE_CENTS,
  PRO_MIN_FEE_CENTS,
} from "@/lib/fees";
import { PRO_LISTING_LIMIT_UPGRADED } from "@/lib/listing-limits";
import { PRO_MONTHLY_PRICE_LABEL } from "@/lib/tax-rules";

const euro = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;

const topics = [
  {
    id: "buyers",
    label: "Für Käufer",
    questions: [
      ["Was finde ich auf CreaHQ?", "Digitale Kreativprodukte von Creatorn: zum Beispiel 3D-Dateien, Presets, Vorlagen, Code, Audio und weitere Downloads."],
      ["Wo finde ich meinen Download?", "Nach bestätigter Zahlung findest du den Download bei deiner Bestellung. Prüfe vor dem Kauf die Angaben zu Inhalt, Format und Nutzung."],
      ["Wie bezahle ich?", "Der Checkout wird über Stripe abgewickelt. Welche Zahlungsmethoden für deinen Kauf verfügbar sind, siehst du direkt beim Bezahlen."],
      ["Die Datei funktioniert nicht – was kann ich tun?", "Schreibe dem Verkäufer über den Chat und nenne das Produkt, das Dateiformat und die Fehlermeldung. Wenn ihr keine Lösung findet, kannst du den Vorgang über deine Bestellung melden."],
      ["Kann ich die Datei vor dem Kauf testen?", "Das hängt vom jeweiligen Produkt ab. Verkäufer können Vorschauen oder Beispieldateien bereitstellen; prüfe die Produktbeschreibung und frage bei offenen Punkten im Chat nach."],
      ["Wie funktioniert der Käuferschutz?", `Der Käuferschutz (${String(BUYER_PROTECTION_PERCENT).replace(".", ",")} % + ${euro(BUYER_PROTECTION_FIXED_CENTS)}) wird nur bei Produktkäufen und Auktionen berechnet. Er fällt nicht an bei Gratis-Downloads, Trinkgeld, Pro-Abo oder Speicher-Add-on. Er ersetzt nicht die Prüfung der Produktbeschreibung oder gesetzliche Rechte.`],
      ["Kann ich einen Kauf widerrufen?", "Bei digitalen Inhalten gelten besondere Widerrufsregeln. Im Checkout wirst du vor der Zahlung um eine ausdrückliche Zustimmung zur sofortigen Bereitstellung gebeten. Lies dazu die Widerrufsinformationen."],
    ],
  },
  {
    id: "sellers",
    label: "Für Verkäufer",
    questions: [
      ["Was kostet mein Shop?", `Free kostet 0 € im Monat: ${FEES.digitalStartPct} % Provision + ${euro(FEES.freeFixedCents)} Festanteil je Verkauf, mindestens ${euro(MIN_FEE_CENTS)}. Pro kostet ${PRO_MONTHLY_PRICE_LABEL} im Monat: ${FEES.proDigitalStartPct} % + ${euro(FEES.proFixedCents)}, mindestens ${euro(PRO_MIN_FEE_CENTS)}. Je ${FEES.tierSize} bezahlte Verkäufe im Monat sinkt die Provision um ${FEES.reductionPerTier} Prozentpunkt – bis ${FEES.digitalFloorPct} % (Free) bzw. ${FEES.proFloorPct} % (Pro). Am Monatsanfang beginnt die Stufe neu. Gratis-Downloads kosten keine Gebühr. Den Käuferschutz (${String(BUYER_PROTECTION_PERCENT).replace(".", ",")} % + ${euro(BUYER_PROTECTION_FIXED_CENTS)}) zahlt der Käufer. Kostenpflichtige Produkte starten ab 1,00 €.`],
      ["Welche Produkte kann ich anbieten?", "CreaHQ ist auf digitale Produkte ausgerichtet. Stelle Dateien und Downloads ein und beschreibe klar, was enthalten ist und welche Nutzung erlaubt ist."],
      ["Warum brauche ich rechtliche Angaben für meinen Shop?", "Vor der Veröffentlichung verlangt CreaHQ Impressumsangaben für den Shop. Hinterlege die erforderlichen Informationen in deinen Einstellungen oder direkt beim Erstellen des ersten Listings."],
      ["Wie finde ich heraus, welche Gebühren anfallen?", "Die Gebühren hängen von deinem Tarif und deiner aktuellen Verkaufsstufe ab. Die Übersicht enthält Beispiele und Mindestgebühren; dein Dashboard zeigt Verkäufe und Auszahlungsstatus."],
      [`Was bietet Pro für ${PRO_MONTHLY_PRICE_LABEL} im Monat?`, `Pro senkt die Provision auf ${FEES.proDigitalStartPct} % + ${euro(FEES.proFixedCents)} (mindestens ${euro(PRO_MIN_FEE_CENTS)}) und bis auf ${FEES.proFloorPct} %, gibt 20 GB Speicher, bis zu ${PRO_LISTING_LIMIT_UPGRADED} Produkte und Pro Spotlight. Dazu kommen HTML/CSS-Editor und Shop-Designs. Der direkte Abo-Abschluss ist derzeit wegen Wartungsarbeiten nicht verfügbar; vorhandene Aktionscodes kannst du weiterhin einlösen.`],
      ["Wie kann ich mein Produkt besser präsentieren?", "Nutze einen konkreten Titel, klare Vorschaubilder und vollständige Angaben zu Inhalt, Dateiformat und Nutzungsrechten. Teile deinen Shop-Link über deine eigenen Kanäle."],
    ],
  },
  {
    id: "safety",
    label: "Sicherheit & Auszahlung",
    questions: [
      ["Sind alle Dateien garantiert sicher?", "Kein technischer Check kann jedes Risiko ausschließen. Öffne keine verdächtigen Dateien und melde auffällige Angebote über die Meldefunktion."],
      ["Was bedeutet ein verifizierter Creator?", "Das Verifizierungszeichen weist auf einen geprüften Profilstatus hin. Es ist keine Garantie für jedes einzelne Produkt, dessen Kompatibilität oder eine bestimmte Kaufentscheidung."],
      ["Wie funktioniert die Auszahlung?", "Im Dashboard siehst du eine Statusvorschau mit der vorgesehenen Haltefrist. Eine tatsächliche Auszahlung ist derzeit wegen Wartungsarbeiten nicht verfügbar; offene Vorgänge können den angezeigten Status ändern."],
      ["Was mache ich bei einem Problem mit einem Kauf?", "Kontaktiere zuerst den Verkäufer und beschreibe das Problem nachvollziehbar. Bleibt es ungelöst, nutze die Meldemöglichkeit bei deiner Bestellung. Eine technische Prüfung ersetzt keine gesetzlichen Ansprüche."],
      ["Wie melde ich ein Angebot oder Profil?", "Nutze die Meldefunktion auf der jeweiligen Produkt- oder Shopseite und gib den Grund möglichst konkret an. So kann das Team den Hinweis prüfen."],
    ],
  },
];

export function FaqStickerBoard() {
  return (
    <section aria-labelledby="faq-heading" className="relative overflow-hidden border-y border-brand/20 bg-brand-soft/40 py-14 sm:py-20">
      <div className="mx-auto w-full max-w-[1920px] px-4 sm:px-6 lg:px-10 xl:px-12">
        <span className="inline-flex rounded-full bg-brand px-3 py-1 text-xs font-bold text-primary-foreground sm:px-4 sm:py-1.5 sm:text-sm">CreaHQ · Gut zu wissen</span>
        <h2 id="faq-heading" className="mt-3 font-display text-2xl font-bold text-brand-ink sm:text-3xl lg:text-4xl">Fragen & Antworten</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">Antworten zu digitalen Käufen, Shops, Gebühren und dem Ablauf auf CreaHQ.</p>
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

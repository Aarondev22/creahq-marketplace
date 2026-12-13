import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link } from "@tanstack/react-router";

const topics = [
  { id: "buyers", label: "Für Käufer", questions: [
    ["Was finde ich auf CreaHQ?", "Digitale Kreativprodukte von echten Creatorn: 3D-Druck-Dateien, Presets, Vorlagen, Code, Audio und weitere Sofort-Downloads."],
    ["Wo finde ich meinen Download?", "Nach bestätigter Zahlung findest du die Download-Datei bei deiner Bestellung. Lies vor dem Kauf die Angaben zu Inhalt, Format und Nutzungslizenz."],
    ["Die Datei ist leer oder funktioniert nicht – was nun?", "Kontaktiere den Verkäufer über den Chat und beschreibe das Problem. Wenn ihr keine Lösung findet, kannst du zur Bestellung eine Reklamation melden. Eine Rückzahlung hängt vom konkreten Fall und den geltenden Rechten ab."],
    ["Wie funktionieren digitale Käufe?", "Digitale Produkte werden nach bestätigter Zahlung direkt zum Download freigegeben. Es gibt keinen Versand und keine Lieferzeit."],
  ]},
  { id: "sellers", label: "Für Verkäufer", questions: [
    ["Was kostet mein Shop?", "Free: 15 % plus 0,40 € (mindestens 0,60 €). Pro: 10 % plus 0,30 € (mindestens 0,50 €) und 4,99 € monatlich. Kostenpflichtige Produkte kosten mindestens 1,00 €; Gratis-Downloads sind ab 0,00 € möglich. Alle 25 Verkäufe sinkt die Provision um einen Prozentpunkt, höchstens fünf Stufen – bis zu 10 % (Free) bzw. 5 % (Pro)."],
    ["Muss ich meinen Shop programmieren?", "Nein. Dein Shop hat bereits eine Standarddarstellung. Optional kannst du ihn im Shop-Studio mit HTML und CSS gestalten. Suche und Produktseiten bleiben einheitlich."],
    ["Was bietet Pro für 4,99 € im Monat?", "Pro ergänzt den visuellen Baustein-Baukasten, die Code-Option, fünf Designvorlagen, zehn Animationen, bis zu fünf Badges und Pro Spotlight. Der bezahlte Abo-Abschluss ist wegen Wartungsarbeiten vorübergehend nicht verfügbar."],
  ]},
  { id: "safety", label: "Sicherheit & Auszahlung", questions: [
    ["Sind alle Dateien und Bilder garantiert sicher?", "Nein. Technische Prüfungen und Meldungen können Risiken reduzieren, aber Schadsoftware oder Fälschungen nicht vollständig ausschließen. Öffne keine verdächtigen Dateien und melde auffällige Angebote."],
    ["Was bedeutet der Echtheitsnachweis?", "Verkäufer können ein Foto ihres Werks mit einem handgeschriebenen Zettel einreichen. Das Team prüft den Nachweis. Ein geprüftes Foto ist keine Garantie für Echtheit oder eine umfassende Produktprüfung."],
    ["Wofür ist die 10-Tage-Haltefrist gedacht?", "Vorgesehen ist, Verkaufserlöse vor der Auszahlung zehn Tage zurückzuhalten; bei offenen Reklamationen kann die Auszahlung pausieren. Die tatsächliche Zahlungsabwicklung muss vor dem Verkaufsstart eingerichtet werden. Das ist keine Garantie eines rechtlichen Treuhandkontos."],
    ["Entscheidet eine KI automatisch über Beschwerden?", "Die automatische Fallentscheidung ist wegen Wartungsarbeiten derzeit nicht verfügbar. Kontaktiere zuerst den Verkäufer und reiche nachvollziehbare Belege ein. Gesetzliche Ansprüche werden durch eine technische Prüfung nicht ersetzt."],
  ]},
];

export function FaqStickerBoard() {
  return <section aria-labelledby="faq-heading" className="relative overflow-hidden border-y border-brand/20 bg-brand-soft/40 py-14 sm:py-20">
    <div className="mx-auto w-full max-w-[1920px] px-4 sm:px-6 lg:px-10 xl:px-12">
      <span className="inline-flex rounded-full bg-brand px-3 py-1 text-xs font-bold text-primary-foreground sm:px-4 sm:py-1.5 sm:text-sm">CreaHQ · Gut zu wissen</span>
      <h2 id="faq-heading" className="mt-3 font-display text-2xl font-bold text-brand-ink sm:text-3xl lg:text-4xl">Fragen & Antworten</h2>
      <Tabs defaultValue="buyers" className="mt-8">
        <TabsList className="no-scrollbar h-auto w-full max-w-full touch-pan-x justify-start gap-1 overflow-x-auto rounded-full border border-brand/20 bg-card p-1 sm:w-auto">
          {topics.map(t => <TabsTrigger key={t.id} value={t.id} className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-3 text-sm font-bold data-[state=active]:bg-brand data-[state=active]:text-primary-foreground sm:px-5 sm:text-base">{t.label}</TabsTrigger>)}
        </TabsList>
        {topics.map(t => <TabsContent key={t.id} value={t.id} className="mt-6">
          <div className="grid gap-4 sm:grid-cols-2">{t.questions.map(([q, a]) => <article key={q} className="rounded-3xl border border-brand/20 bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-brand/50 sm:p-6">
            <h3 className="font-display text-lg font-bold leading-snug text-brand-ink sm:text-xl">{q}</h3>
            <p className="mt-3 text-sm leading-7 text-muted-foreground sm:text-base sm:leading-8">{a}</p>
          </article>)}</div>
        </TabsContent>)}
      </Tabs>
      <div className="mt-8 flex flex-wrap gap-6 text-base"><Link to="/gebuehren" className="font-medium text-foreground underline underline-offset-4">Gebührenübersicht</Link><Link to="/kontakt" className="font-medium text-foreground underline underline-offset-4">Kontakt</Link></div>
    </div>
  </section>;
}

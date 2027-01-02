import { createFileRoute, Link } from "@tanstack/react-router";
import { Banknote, Check, Clock, FileCheck2, MessageSquare, RefreshCw, Scale, ShieldCheck, Sparkles } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { FEES } from "@/lib/fees";
import { PRO_MONTHLY_PRICE_LABEL } from "@/lib/tax-rules";

export const Route = createFileRoute("/verkaufen/guide")({
  head: () => ({
    meta: [
      { title: "Verkäufer-Guide — CreaHQ" },
      { name: "description", content: "Praktische Hinweise zu Service-Paketen, Briefing, Lieferzeiten, Überarbeitungen, Gebühren und 18+-Auszahlung auf CreaHQ." },
      { property: "og:title", content: "Verkäufer-Guide — CreaHQ" },
      { property: "og:description", content: "Service-Angebote, Briefing, Lieferung, Treuhand und Gebühren verständlich erklärt." },
    ],
  }),
  component: GuidePage,
});

const euro = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;

function GuidePage() {
  return (
    <PageShell
      eyebrow="Verkäufer-Guide"
      title="Dein Service-Angebot, Schritt für Schritt."
      lead="Die wichtigsten Punkte, um kreative Services mit Paketen, Briefing-Fragen, Lieferzeit und Überarbeitungen verständlich anzubieten und deine Aufträge im Blick zu behalten."
    >
      <div className="not-prose mb-8 grid gap-3 sm:grid-cols-3">
        <QuickLink to="/gebuehren" icon={<Banknote className="h-5 w-5" />} label="Gebühren verstehen" />
        <QuickLink to="/hilfe" icon={<MessageSquare className="h-5 w-5" />} label="Häufige Fragen" />
        <QuickLink to="/kontakt" icon={<ShieldCheck className="h-5 w-5" />} label="Hilfe erhalten" />
      </div>

      <div className="space-y-10">
        <GuideSection icon={<FileCheck2 className="h-5 w-5" />} title="1. Richte deinen Shop vollständig ein">
          <p>Ergänze ein klares Profil und die rechtlichen Angaben deines Shops. Ein Impressum ist vor der Veröffentlichung eines Service-Angebots erforderlich. Käufer können so erkennen, mit welchem Shop sie Kontakt aufnehmen.</p>
          <p>Für Auszahlungen musst du mindestens 18 Jahre alt sein oder eine Einwilligung deiner Erziehungsberechtigten vorlegen. Beim Aktivieren der Auszahlung und beim Verkäufer-Start wird diese Bestätigung abgefragt.</p>
        </GuideSection>

        <GuideSection icon={<Sparkles className="h-5 w-5" />} title="2. Erstelle ein Service-Angebot mit Paketen">
          <p>Beschreibe die Leistung klar und lege ein bis drei Pakete an: Basic ist Pflicht, Standard und Premium sind optional. Jedes Paket hat einen Namen, eine Beschreibung, einen Preis ab 1,00 €, eine Lieferzeit in Tagen und die Anzahl enthaltener Überarbeitungen.</p>
          <div className="not-prose mt-4 grid gap-3 sm:grid-cols-2">
            <Checklist title="Vor dem Veröffentlichen prüfen" items={[
              "Vorschaubilder zeigen die tatsächliche Leistung.",
              "Jedes Paket nennt Umfang, Lieferzeit und Überarbeitungen.",
              "Briefing-Fragen sind konkret und mindestens eine Frage ist Pflicht.",
              "Du darfst die angebotenen Inhalte und Bestandteile verwenden.",
            ]} />
            <div className="rounded-2xl border border-border bg-card p-4">
              <h3 className="flex items-center gap-2 font-bold text-brand-ink"><Clock className="h-4 w-4 text-brand" /> Briefing & Lieferfrist</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Nach dem Kauf beantwortet der Käufer dein Briefing. Erst mit dem vollständigen Briefing startet die Lieferfrist. Lade die Lieferung im Auftrag hoch und beschreibe kurz, was enthalten ist.
              </p>
            </div>
          </div>
        </GuideSection>

        <GuideSection icon={<RefreshCw className="h-5 w-5" />} title="3. Lieferung, Überarbeitung und Abnahme">
          <p>Der Käufer kann nach der Lieferung Überarbeitungen anfragen, maximal so viele, wie im gebuchten Paket enthalten sind. Ist er zufrieden, nimmt er die Leistung ab. Nach der Abnahme bleibt das Geld 10 Tage in Treuhand, bevor der Auftrag abgeschlossen wird.</p>
        </GuideSection>

        <GuideSection icon={<Banknote className="h-5 w-5" />} title="4. Preise und Gebühren">
          <p>Die Verkaufsgebühr setzt sich aus einem prozentualen Anteil und einem festen Betrag zusammen. Die konkrete Stufe richtet sich nach den abgeschlossenen Verkäufen des aktuellen Monats.</p>
          <div className="not-prose mt-4 grid gap-3 sm:grid-cols-2">
            <FeeCard title="Free" start={`${FEES.digitalStartPct} %`} floor={`${FEES.digitalFloorPct} %`} fixed={euro(FEES.freeFixedCents)} minimum={euro(60)} />
            <FeeCard title="Pro" start={`${FEES.proDigitalStartPct} %`} floor={`${FEES.proFloorPct} %`} fixed={euro(FEES.proFixedCents)} minimum={euro(50)} />
          </div>
          <p className="mt-3">Alle 25 Verkäufe sinkt der Prozentsatz um einen Prozentpunkt. Nach fünf Stufen ist der Mindestwert erreicht. Pro kostet {PRO_MONTHLY_PRICE_LABEL} im Monat. Vollständige Details und Beispiele findest du in der <Link to="/gebuehren">Gebührenübersicht</Link>.</p>
        </GuideSection>

        <GuideSection icon={<Clock className="h-5 w-5" />} title="5. Nach dem Verkauf">
          <p>Im Dashboard siehst du deine Service-Angebote und Service-Aufträge als Verkäufer. Briefing, Lieferdateien, Überarbeitungswünsche und das Protokoll liegen am Auftrag. Die CreaHQ-Schutzgebühr (3,2 % + 0,30 €) zahlt der Käufer zusätzlich zum Kaufpreis; bei aktivem Pro beträgt sie 0 €.</p>
          <div className="not-prose mt-4 rounded-2xl border border-brand/20 bg-brand-soft/40 p-4 text-sm leading-6 text-brand-ink">
            Halte Paketbeschreibungen, Lieferzeiten und Briefing-Fragen aktuell. Wenn du eine Frage zum Auftrag klären musst, nutze den Nachrichtenbereich und bleib bei konkreten, nachvollziehbaren Informationen.
          </div>
        </GuideSection>

        <GuideSection icon={<MessageSquare className="h-5 w-5" />} title="6. Kommunikation und Support">
          <p>Antworte auf Käuferfragen sachlich und mit den relevanten Details zu Umfang, Dateiformat und Nutzung. Bei einem technischen Problem helfen eine genaue Beschreibung und ein Screenshot oft weiter. Plattformfragen kannst du über die <Link to="/kontakt">Kontaktseite</Link> senden.</p>
        </GuideSection>

        <GuideSection icon={<Scale className="h-5 w-5" />} title="7. Rechte, 18+ und Verantwortung">
          <p>Du bist für die von dir eingestellten Inhalte, Leistungsbeschreibungen und erforderlichen Rechte verantwortlich. Nutze keine fremden Marken, Werke oder geschützten Bestandteile ohne die notwendige Erlaubnis.</p>
          <p>Auszahlungen sind erst ab 18 Jahren oder mit Einwilligung der Erziehungsberechtigten möglich. Ohne Nachweis werden Angebote pausiert und offene Zahlungen gegebenenfalls erstattet. Prüfe außerdem deine Informations-, Steuer- und Verbraucherpflichten; Hinweise findest du in den <Link to="/agb">AGB</Link> und den <Link to="/widerruf">Widerrufsinformationen</Link>.</p>
        </GuideSection>

        <div className="not-prose rounded-3xl border border-brand/25 bg-brand-soft/50 p-5 sm:p-7">
          <div className="flex items-start gap-3">
            <Check className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
            <div>
              <h2 className="font-display text-xl font-black text-brand-ink">Bereit, dein erstes Service-Angebot einzustellen?</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">Prüfe Pakete, Briefing-Fragen und Lieferzeiten, bevor du veröffentlichst. So wissen Käufer von Anfang an, was sie erhalten.</p>
              <Link to="/verkaufen/neu" search={{ edit: undefined }} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground transition-colors hover:bg-brand/90">
                Service-Angebot erstellen
              </Link>
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

function QuickLink({ to, icon, label }: { to: "/gebuehren" | "/hilfe" | "/kontakt"; icon: React.ReactNode; label: string }) {
  return (
    <Link to={to} className="flex min-h-14 items-center gap-3 rounded-2xl border border-border bg-card px-4 text-sm font-bold text-brand-ink transition-colors hover:border-brand hover:text-brand">
      <span className="text-brand">{icon}</span>{label}
    </Link>
  );
}

function GuideSection({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand text-primary-foreground">{icon}</span>
        <h2 className="font-display text-xl font-black text-brand-ink sm:text-2xl">{title}</h2>
      </div>
      <div className="space-y-3 text-sm leading-7 text-muted-foreground">{children}</div>
    </section>
  );
}

function Checklist({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <h3 className="font-bold text-brand-ink">{title}</h3>
      <ul className="mt-2 space-y-2">
        {items.map((item) => <li key={item} className="flex gap-2 text-sm leading-5 text-muted-foreground"><Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />{item}</li>)}
      </ul>
    </div>
  );
}

function FeeCard({ title, start, floor, fixed, minimum }: { title: string; start: string; floor: string; fixed: string; minimum: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <h3 className="font-display text-lg font-black text-brand-ink">{title}</h3>
      <p className="mt-2 text-sm text-muted-foreground">Start: <strong className="text-brand-ink">{start}</strong> · Mindestprovision: <strong className="text-brand-ink">{floor}</strong></p>
      <p className="mt-1 text-sm text-muted-foreground">Fester Anteil: {fixed} · Mindestgebühr: {minimum}</p>
    </div>
  );
}

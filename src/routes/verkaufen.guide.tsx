import { createFileRoute, Link } from "@tanstack/react-router";
import { Banknote, Check, Download, FileCheck2, MessageSquare, Scale, ShieldCheck, Sparkles } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import {
  BUYER_PROTECTION_FIXED_CENTS,
  BUYER_PROTECTION_PERCENT,
  FEES,
  MIN_FEE_CENTS,
  PRO_MIN_FEE_CENTS,
} from "@/lib/fees";
import { BOOST_DURATION_DAYS, BOOST_LABEL } from "@/lib/boost-rules";
import { MIN_PAID_PRICE_CENTS } from "@/lib/launch-rules";
import {
  FREE_LISTING_LIMIT,
  FREE_LISTING_LIMIT_UPGRADED,
  PRO_LISTING_LIMIT,
  PRO_LISTING_LIMIT_UPGRADED,
  SALES_FOR_LISTING_UPGRADE,
  STORAGE_ADDON_PRICE_CENTS_PER_STEP,
  STORAGE_ADDON_STEP_GB,
  getStorageQuotaLabel,
} from "@/lib/listing-limits";
import { PRO_MONTHLY_PRICE_LABEL } from "@/lib/tax-rules";

const euro = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;

export const Route = createFileRoute("/verkaufen/guide")({
  head: () => ({
    meta: [
      { title: "Verkäufer-Guide — CreaHQ" },
      { name: "description", content: "Praktische Hinweise zu digitalen Listings, Shop-Angaben, Gebühren und Verkäufen auf CreaHQ." },
      { property: "og:title", content: "Verkäufer-Guide — CreaHQ" },
      { property: "og:description", content: "Digitale Listings, Shop-Angaben und Gebühren verständlich erklärt." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GuidePage,
});

function GuidePage() {
  return (
    <PageShell
      eyebrow="Verkäufer-Guide"
      title="Dein digitaler Shop, Schritt für Schritt."
      lead="Die wichtigsten Punkte, um ein Produkt verständlich einzustellen, Käufer gut zu informieren und deinen Verkauf im Blick zu behalten."
    >
      <div className="not-prose mb-8 grid gap-3 sm:grid-cols-3">
        <QuickLink to="/gebuehren" icon={<Banknote className="h-5 w-5" />} label="Gebühren verstehen" />
        <QuickLink to="/hilfe" icon={<MessageSquare className="h-5 w-5" />} label="Häufige Fragen" />
        <QuickLink to="/kontakt" icon={<ShieldCheck className="h-5 w-5" />} label="Hilfe erhalten" />
      </div>

      <div className="space-y-10">
        <GuideSection icon={<FileCheck2 className="h-5 w-5" />} title="1. Richte deinen Shop vollständig ein">
          <p>Ergänze ein klares Profil und die rechtlichen Angaben deines Shops. Ein Impressum ist vor der Veröffentlichung eines Verkaufsangebots erforderlich. Käufer können so erkennen, mit welchem Shop sie Kontakt aufnehmen.</p>
          <div className="not-prose mt-4 rounded-2xl border border-brand/20 bg-brand-soft/40 p-4 text-sm leading-6 text-brand-ink">
            Beschreibe dein Angebot und deine Rolle ehrlich. Rechtliche Pflichten können je nach deiner Tätigkeit unterschiedlich sein; dieser Guide ersetzt keine individuelle Rechts- oder Steuerberatung.
          </div>
        </GuideSection>

        <GuideSection icon={<Sparkles className="h-5 w-5" />} title="2. Erstelle ein Listing, das Fragen beantwortet">
          <p>Ein guter Titel benennt das Produkt, nicht nur den Stil. Beschreibe, was genau enthalten ist, in welchem Format und Umfang die Datei bereitgestellt wird und welche Voraussetzungen zur Nutzung nötig sind.</p>
          <div className="not-prose mt-4 grid gap-3 sm:grid-cols-2">
            <Checklist title="Vor dem Veröffentlichen prüfen" items={[
              "Vorschaubilder zeigen das tatsächliche Produkt.",
              "Dateityp, Inhalt und eventuelle Softwarevoraussetzungen sind genannt.",
              "Preis und Nutzungsrechte sind klar beschrieben.",
              "Du darfst die angebotenen Inhalte und Bestandteile verwenden.",
            ]} />
            <div className="rounded-2xl border border-border bg-card p-4">
              <h3 className="font-bold text-brand-ink">Digitale Bereitstellung</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">CreaHQ ist auf digitale Produkte ausgerichtet. Lade die Datei über den Produkteditor hoch und prüfe vor dem Veröffentlichen, ob sie vollständig und korrekt ist.</p>
            </div>
          </div>
          <div className="not-prose mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card p-4">
              <h3 className="font-bold text-brand-ink">Speicher</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Free: {getStorageQuotaLabel(false)} Speicher gesamt. Pro: {getStorageQuotaLabel(true)} Speicher gesamt. Für Pro gibt es optional ein Speicher-Add-on mit +{STORAGE_ADDON_STEP_GB} GB für {euro(STORAGE_ADDON_PRICE_CENTS_PER_STEP)} pro Monat.</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <h3 className="font-bold text-brand-ink">Produktlimits</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Free: bis zu {FREE_LISTING_LIMIT} Produkte, ab {SALES_FOR_LISTING_UPGRADE} Verkäufen bis zu {FREE_LISTING_LIMIT_UPGRADED}. Pro: bis zu {PRO_LISTING_LIMIT} Produkte, ab {SALES_FOR_LISTING_UPGRADE} Verkäufen bis zu {PRO_LISTING_LIMIT_UPGRADED}.</p>
            </div>
          </div>
        </GuideSection>

        <GuideSection icon={<Banknote className="h-5 w-5" />} title="3. Preise und Gebühren">
          <p>Die Verkaufsgebühr setzt sich aus einem prozentualen Anteil und einem festen Betrag zusammen. Die konkrete Stufe richtet sich nach den abgeschlossenen Verkäufen des aktuellen Monats.</p>
          <div className="not-prose mt-4 grid gap-3 sm:grid-cols-2">
            <FeeCard title="Free" start={`${FEES.digitalStartPct} %`} floor={`${FEES.digitalFloorPct} %`} fixed={euro(FEES.freeFixedCents)} minimum={euro(MIN_FEE_CENTS)} price="0 € / Monat" />
            <FeeCard title="Pro" start={`${FEES.proDigitalStartPct} %`} floor={`${FEES.proFloorPct} %`} fixed={euro(FEES.proFixedCents)} minimum={euro(PRO_MIN_FEE_CENTS)} price={`${PRO_MONTHLY_PRICE_LABEL} / Monat`} />
          </div>
          <p className="mt-3">Alle {FEES.tierSize} Verkäufe sinkt der Prozentsatz um {FEES.reductionPerTier} Prozentpunkt. Nach fünf Stufen ist der Mindestwert erreicht. Gratis-Downloads kosten keine Gebühr. Kostenpflichtige Produkte starten ab {euro(MIN_PAID_PRICE_CENTS)}. Vollständige Details und Beispiele findest du in der <Link to="/gebuehren">Gebührenübersicht</Link>.</p>
          <div className="not-prose mt-4 rounded-2xl border border-brand/20 bg-brand-soft/40 p-4 text-sm leading-6 text-brand-ink">
            Käuferschutz nur für Käufer: {String(BUYER_PROTECTION_PERCENT).replace(".", ",")} % + {euro(BUYER_PROTECTION_FIXED_CENTS)} je Produktkauf oder Auktionskauf. Kein Käuferschutz bei Gratis-Downloads, Trinkgeld, Pro-Abo oder Speicher-Add-on.
          </div>
        </GuideSection>

        <GuideSection icon={<Sparkles className="h-5 w-5" />} title="4. Auktionen, Startzeitplanung und Boost">
          <p>Neben Festpreisen kannst du Auktionen anlegen. Auktionen eignen sich besonders für 1-von-1-Einzelstücke: Der Startpreis und die Mindestschritte stehen vorab fest, Gebote sind bindend.</p>
          <p>Du kannst die Startzeit deines Produkts planen. Bis zum Start zeigt die öffentliche Vorschaukarte nur Titel, Bild, Kategorie und Verkäuferinfos – Beschreibung, Preis, Dateien und Lizenzen werden erst zum Start sichtbar. Interessierte können das Produkt mit „Merken“ vormerken.</p>
          <p>Mit einem temporären {BOOST_DURATION_DAYS}-Tage-Boost („{BOOST_LABEL}“) erscheint dein Produkt eine Zeit lang besonders prominent. Der Boost läuft automatisch aus.</p>
        </GuideSection>

        <GuideSection icon={<Download className="h-5 w-5" />} title="5. Nach dem Verkauf">
          <p>Nach bestätigter Zahlung erhält der Käufer Zugriff auf die bereitgestellte digitale Datei. Der Verkaufserlös bleibt 10 Tage in der CreaHQ-Treuhand, bevor er zur Auszahlung bereitsteht. Im Dashboard siehst du Verkäufe, Gebühren und eine Vorschau des Auszahlungsstatus. Die tatsächliche Auszahlung ist derzeit wegen Wartungsarbeiten nicht verfügbar; offene Vorgänge können den angezeigten Status beeinflussen.</p>
          <div className="not-prose mt-4 rounded-2xl border border-brand/20 bg-brand-soft/40 p-4 text-sm leading-6 text-brand-ink">
            Halte Dateien und Listing-Beschreibung auf demselben Stand. Wenn du eine Frage zum Kauf klären musst, nutze den Nachrichtenbereich und bleib bei konkreten, nachvollziehbaren Informationen.
          </div>
        </GuideSection>

        <GuideSection icon={<MessageSquare className="h-5 w-5" />} title="6. Pausierung statt Sofort-Löschung">
          <p>Wird ein Produkt lange nicht verkauft, wird es zunächst gewarnt und danach pausiert – nicht sofort gelöscht. Verkäufer können im Dashboard reagieren und den Timer zurücksetzen. Produkte mit abgeschlossenen Verkäufen bleiben für Alt-Käufer zugänglich.</p>
          <p>Wenn dein Speicherkontingent überschritten wird, werden aktive Produkte pausiert. Du kannst Speicher freigeben oder ein Add-on buchen und die Produkte wieder aktivieren.</p>
        </GuideSection>

        <GuideSection icon={<Scale className="h-5 w-5" />} title="7. Rechte, Alter und Verantwortung">
          <p>Du bist für die von dir eingestellten Inhalte, Produktinformationen und erforderlichen Rechte verantwortlich. Nutze keine fremden Marken, Werke oder geschützten Bestandteile ohne die notwendige Erlaubnis.</p>
          <p>Für Auszahlungen musst du mindestens 18 Jahre alt sein oder die Zustimmung deiner Erziehungsberechtigten nachweisen. Ohne Nachweis können Produkte pausiert und offene Zahlungen an den Käufer zurückerstattet werden.</p>
          <p>Prüfe außerdem, welche Informations-, Steuer- und Verbraucherpflichten für dein Angebot gelten. Hinweise zur Plattform findest du in den <Link to="/agb">AGB</Link>; bei individuellen Fragen wende dich bitte an eine qualifizierte Beratungsstelle.</p>
        </GuideSection>

        <div className="not-prose rounded-3xl border border-brand/25 bg-brand-soft/50 p-5 sm:p-7">
          <div className="flex items-start gap-3">
            <Check className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
            <div>
              <h2 className="font-display text-xl font-black text-brand-ink">Bereit, dein erstes Produkt einzustellen?</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">Prüfe Shop-Angaben und Produktdetails, bevor du veröffentlichst. So wissen Käufer von Anfang an, was sie erhalten.</p>
              <Link to="/verkaufen/neu" search={{ edit: undefined }} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground transition-colors hover:bg-brand/90">
                Produkt erstellen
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

function FeeCard({ title, start, floor, fixed, minimum, price }: { title: string; start: string; floor: string; fixed: string; minimum: string; price: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-lg font-black text-brand-ink">{title}</h3>
        <span className="text-sm font-bold text-muted-foreground">{price}</span>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Start: <strong className="text-brand-ink">{start}</strong> · Mindestprovision: <strong className="text-brand-ink">{floor}</strong></p>
      <p className="mt-1 text-sm text-muted-foreground">Fester Anteil: {fixed} · Mindestgebühr: {minimum}</p>
    </div>
  );
}

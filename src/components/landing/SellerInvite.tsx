import { motion } from "motion/react";
import { Store, ArrowRight, TrendingUp, BadgeEuro, CalendarOff, TrendingDown } from "lucide-react";
import { Link } from "@tanstack/react-router";
import {
  BUYER_PROTECTION_FIXED_CENTS,
  BUYER_PROTECTION_PERCENT,
  FEES,
  MIN_FEE_CENTS,
  PRO_MIN_FEE_CENTS,
} from "@/lib/fees";
import { PRO_MONTHLY_PRICE_LABEL } from "@/lib/tax-rules";
import {
  FREE_LISTING_LIMIT,
  FREE_LISTING_LIMIT_UPGRADED,
  PRO_LISTING_LIMIT,
  PRO_LISTING_LIMIT_UPGRADED,
  SALES_FOR_LISTING_UPGRADE,
  getStorageQuotaLabel,
} from "@/lib/listing-limits";

const euroCents = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;

const PERKS = [
  {
    icon: BadgeEuro,
    value: "0 €",
    title: "Einstellgebühr",
    text: "Shop eröffnen und Design Services anlegen ohne Startkosten.",
  },
  {
    icon: CalendarOff,
    value: "0 €",
    title: "Grundgebühr im Free-Tarif",
    text: "Kein Abo, kein Risiko. Im Free-Tarif zahlst du nur bei Verkäufen.",
  },
  {
    icon: TrendingDown,
    value: `−${FEES.reductionPerTier} Prozentpunkt`,
    title: `je ${FEES.tierSize} Verkäufe im Monat`,
    text: "Die Provision sinkt mit jedem Verkauf im Monat. Am Monatsanfang beginnt die Stufe neu.",
  },
];

export function SellerInvite() {
  return (
    <section id="verkaufen" className="mx-auto w-full max-w-[1920px] px-4 py-14 sm:px-6 lg:px-10 xl:px-12">
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.6 }}
        className="relative overflow-hidden rounded-[2rem] border border-brand/30 bg-gradient-to-br from-brand-soft via-card to-surface-warm p-6 sm:p-10 lg:rounded-none lg:border-x-0 lg:p-14"
      >
        <div aria-hidden className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-brand/20 blur-3xl" />
        <div aria-hidden className="absolute -bottom-12 -left-12 h-44 w-44 rounded-full bg-brand/20 blur-3xl" />

        <div className="relative grid gap-8 md:grid-cols-[1.4fr_1fr] md:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand-ink px-4 py-1.5 text-sm font-bold uppercase tracking-widest text-background">
              <Store className="h-4 w-4" />
              Für Creator
            </div>
            <h2 className="mt-4 font-display text-3xl font-black leading-tight text-brand-ink sm:text-3xl md:text-4xl xl:text-5xl">
              Du machst Sachen?<br />
              <span className="text-brand">Mach daraus Umsatz.</span>
            </h2>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Gestalte dein Profil und erstelle Service-Angebote mit Paketen, Briefing-Fragen, Lieferzeit und Überarbeitungen. Nach dem Kauf startet die Lieferfrist mit dem Briefing, das Geld bleibt 10 Tage in Treuhand.
            </p>

            <div className="mt-6 rounded-3xl border border-brand/30 bg-card/90 p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-bold uppercase tracking-widest text-brand-ink">
                  <TrendingUp className="h-3.5 w-3.5" /> Faire Gebühren
                </span>
                <span className="text-xs font-semibold text-muted-foreground">Keine versteckten Kosten</span>
              </div>
              <h2 className="mt-3 font-display text-2xl font-black leading-tight text-brand-ink sm:text-3xl">
                Free ohne Grundgebühr. <span className="text-brand">Pro mit festem Monatspreis.</span>
              </h2>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {PERKS.map(({ icon: Icon, value, title, text }) => (
                  <div key={title} className="rounded-2xl border border-border bg-surface/70 p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-display text-xl font-black leading-tight text-brand-ink">{value}</h3>
                        <p className="text-xs font-bold uppercase tracking-widest text-brand">{title}</p>
                        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-brand-soft/70 px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-brand-ink">Free</span>
                    <span className="text-xs font-bold text-muted-foreground">0,00 € / Monat</span>
                  </div>
                  <div className="mt-1 font-display text-lg font-black text-brand-ink">
                    {FEES.digitalStartPct} % <span className="text-muted-foreground">→</span> {FEES.digitalFloorPct} % Provision
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    + {euroCents(FEES.freeFixedCents)} Festanteil je Verkauf, mindestens {euroCents(MIN_FEE_CENTS)}
                  </p>
                </div>
                <div className="rounded-2xl bg-gold/20 px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-brand-ink">Pro</span>
                    <span className="text-xs font-bold text-muted-foreground">{PRO_MONTHLY_PRICE_LABEL} / Monat</span>
                  </div>
                  <div className="mt-1 font-display text-lg font-black text-brand-ink">
                    {FEES.proDigitalStartPct} % <span className="text-muted-foreground">→</span> {FEES.proFloorPct} % Provision
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    + {euroCents(FEES.proFixedCents)} Festanteil je Verkauf, mindestens {euroCents(PRO_MIN_FEE_CENTS)}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                Die Provision sinkt pro Monat: Je {FEES.tierSize} bezahlte Verkäufe im Monat {FEES.reductionPerTier} Prozentpunkt weniger,
                bis {FEES.digitalFloorPct} % (Free) bzw. {FEES.proFloorPct} % (Pro). Am 1. des Monats beginnt die Stufe neu.
                Der Festanteil kommt zur Prozentgebühr dazu. Es gilt immer mindestens die Mindestgebühr. Service-Pakete starten ab 1,00 €.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                CreaHQ-Schutzgebühr für Käufer: {String(BUYER_PROTECTION_PERCENT).replace(".", ",")} % + {euroCents(BUYER_PROTECTION_FIXED_CENTS)} je Service-Bestellung, im Checkout zusätzlich zum Kaufpreis. Bei aktivem CreaHQ Pro: 0 €.
                Auszahlungen sind erst ab 18 Jahren oder mit Einwilligung der Erziehungsberechtigten möglich.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                Free: bis zu {FREE_LISTING_LIMIT} Service-Angebote (ab {SALES_FOR_LISTING_UPGRADE} Verkäufen bis zu {FREE_LISTING_LIMIT_UPGRADED}) und {getStorageQuotaLabel(false)} Speicher gesamt.
                Pro: bis zu {PRO_LISTING_LIMIT} Service-Angebote (ab {SALES_FOR_LISTING_UPGRADE} Verkäufen bis zu {PRO_LISTING_LIMIT_UPGRADED}) und {getStorageQuotaLabel(true)} Speicher gesamt, optional erweiterbar.
              </p>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-4">
              <Link
                to="/auth" search={{ mode: "signup" as const }}
                className="group inline-flex items-center gap-2 rounded-full bg-brand-ink px-7 py-3.5 text-base font-bold text-primary-foreground transition-transform hover:scale-105"
              >
                Shop kostenlos eröffnen
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <Link to="/gebuehren" className="text-sm font-semibold text-brand hover:underline">
                Gebühren →
              </Link>
              <Link to="/verkaufen/guide" className="text-sm font-semibold text-brand hover:underline">
                Verkäufer-Guide (Pakete & Briefing) →
              </Link>
            </div>
          </div>

          <motion.div
            className="relative mx-auto w-full max-w-sm"
            animate={{ y: [0, -6, 0] }}
            transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
          >
            <div className="rounded-3xl border border-border bg-card p-6 brand-glow">
              <div className="flex items-center gap-3">
                <div className="min-w-0">
                  <div className="truncate font-display text-xl font-bold text-brand-ink">dein-shop</div>
                  <div className="text-sm text-muted-foreground">creahq.app/dein-shop</div>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-3 gap-2">
                <div className="aspect-square rounded-xl bg-surface-warm" />
                <div className="aspect-square rounded-xl bg-brand-soft/60" />
                <div className="aspect-square rounded-xl bg-surface-warm" />
              </div>
              <div className="mt-4 flex items-center justify-between text-sm">
                <span className="font-semibold text-brand-ink">3 Service-Pakete</span>
                <span className="rounded-full bg-success/15 px-2 py-0.5 font-bold text-success">Live</span>
              </div>
            </div>
          </motion.div>
        </div>
      </motion.div>
    </section>
  );
}

import { motion } from "motion/react";
import { Store, ArrowRight, TrendingUp, BadgeEuro, CalendarOff, HandCoins, TrendingDown } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { FEES } from "@/lib/fees";

const euroCents = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;

const PERKS = [
  {
    icon: BadgeEuro,
    value: "0 €",
    title: "Einstellgebühr",
    text: "Unbegrenzt viele digitale Produkte komplett kostenlos hochladen.",
  },
  {
    icon: CalendarOff,
    value: "0 €",
    title: "pro Monat im Free-Tarif",
    text: "Kein Abo, kein Risiko. Im Free-Modus startest du kostenlos.",
  },
  {
    icon: HandCoins,
    value: "Nur bei Erfolg",
    title: "CreaHQ verdient mit",
    text: "CreaHQ verdient nur etwas, wenn du auch wirklich Umsatz machst.",
  },
  {
    icon: TrendingDown,
    value: "−1 Prozentpunkt",
    title: `alle ${FEES.tierSize} Verkäufe`,
    text: "Sinkende Gebührenstaffel: Mit jedem Erfolg wird deine Provision kleiner.",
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
        className="relative overflow-hidden rounded-[2rem] border border-brand/30 bg-gradient-to-br from-brand-soft via-card to-amber-100/40 p-6 sm:p-10 lg:rounded-none lg:border-x-0 lg:p-14"
      >
        <div aria-hidden className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-brand/20 blur-3xl" />
        <div aria-hidden className="absolute -bottom-12 -left-12 h-44 w-44 rounded-full bg-amber-300/40 blur-3xl" />

        <div className="relative grid gap-8 md:grid-cols-[1.4fr_1fr] md:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand px-4 py-1.5 text-sm font-bold uppercase tracking-widest text-primary-foreground">
              <Store className="h-4 w-4" />
              Für Creator
            </div>
            <h2 className="mt-4 font-display text-3xl font-black leading-tight text-brand-ink sm:text-3xl md:text-4xl xl:text-5xl">
              Du machst Sachen?<br />
              <span className="text-brand">Mach daraus Umsatz.</span>
            </h2>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Gestalte dein Profil und bereite digitale Produkte vor. Die Datei wird nach dem Kauf direkt herunterladbar.
            </p>

            <div className="mt-6 rounded-3xl border border-brand/30 bg-card/90 p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-brand-ink">
                  <TrendingUp className="h-3.5 w-3.5" /> Faire Gebühren
                </span>
                <span className="text-xs font-semibold text-muted-foreground">Keine versteckten Kosten</span>
              </div>
              <p className="mt-3 font-display text-2xl font-black leading-tight text-brand-ink sm:text-3xl">
                Du zahlst nur, wenn du <span className="text-brand">verkaufst.</span>
              </p>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {PERKS.map(({ icon: Icon, value, title, text }) => (
                  <div key={title} className="rounded-2xl border border-border bg-surface/70 p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-display text-xl font-black leading-tight text-brand-ink">{value}</p>
                        <p className="text-[11px] font-bold uppercase tracking-widest text-brand">{title}</p>
                        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-brand-soft/70 px-4 py-3">
                  <span className="text-sm font-bold text-brand-ink">Free</span>
                  <span className="font-display text-lg font-black text-brand-ink">
                    {FEES.digitalStartPct} % <span className="text-muted-foreground">→</span> {FEES.digitalFloorPct} %
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-amber-100/70 px-4 py-3">
                  <span className="text-sm font-bold text-brand-ink">Pro</span>
                  <span className="font-display text-lg font-black text-brand-ink">
                    {FEES.proDigitalStartPct} % <span className="text-muted-foreground">→</span> {FEES.proFloorPct} %
                  </span>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                Provision je Verkauf, zzgl. Festanteil {euroCents(FEES.freeFixedCents)} (Free) bzw. {euroCents(FEES.proFixedCents)} (Pro).
                Mindestgebühr 0,60 € (Free) bzw. 0,50 € (Pro). Kostenpflichtige Produkte ab 1,00 €.
              </p>
            </div>

            <div className="mt-5 grid gap-2 sm:grid-cols-3">
              <div className="rounded-2xl border border-border bg-surface/70 p-3">
                <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Etsy</p>
                <p className="mt-1 text-sm font-bold text-brand-ink">0,20 $ pro Listing</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Einstellgebühr pro Produkt, auch ohne Verkauf. Dazu 6,5 % Transaktion und Zahlungsgebühren.
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-surface/70 p-3">
                <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Gumroad</p>
                <p className="mt-1 text-sm font-bold text-brand-ink">10 % pauschal</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Plus Zahlungsgebühren. Bei Discover-Verkäufen bis zu 30 %.
                </p>
              </div>
              <div className="rounded-2xl border border-brand/40 bg-brand-soft/60 p-3">
                <p className="text-[11px] font-bold uppercase tracking-widest text-brand">CreaHQ</p>
                <p className="mt-1 text-sm font-bold text-brand-ink">0 € Einstellgebühr</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Unbegrenzte Produkte. Die Provision sinkt mit jeder Verkaufsstaffel.
                </p>
              </div>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-4">
              <Link
                to="/auth" search={{ mode: "signup" as const }}
                className="group inline-flex items-center gap-2 rounded-full bg-brand-ink px-7 py-3.5 text-base font-bold text-white transition-transform hover:scale-105"
              >
                Shop kostenlos eröffnen
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <Link to="/gebuehren" className="text-sm font-semibold text-brand hover:underline">
                Gebühren →
              </Link>
              <Link to="/verkaufen/guide" className="text-sm font-semibold text-brand hover:underline">
                Verkäufer-Guide (Marketing & Downloads) →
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
                <span className="font-semibold text-brand-ink">3 Produkte</span>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-700">Live</span>
              </div>
            </div>
          </motion.div>
        </div>
      </motion.div>
    </section>
  );
}

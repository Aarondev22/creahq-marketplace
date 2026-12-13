import { motion } from "motion/react";
import { Store, ArrowRight } from "lucide-react";
import { Link } from "@tanstack/react-router";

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

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-brand/30 bg-card/70 p-4">
                <div className="text-xs font-bold uppercase tracking-widest text-brand">Digital</div>
                <div className="font-display text-3xl font-black text-brand-ink">15 %<span className="text-sm font-bold text-muted-foreground"> + 0,40 €</span></div>
              </div>
              <div className="rounded-2xl border border-amber-300/60 bg-card/70 p-4">
                <div className="text-xs font-bold uppercase tracking-widest text-amber-700">Pro</div>
                <div className="font-display text-3xl font-black text-brand-ink">10 %<span className="text-sm font-bold text-muted-foreground"> + 0,30 €</span></div>
              </div>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Keine monatliche Grundgebühr. Alle 25 Verkäufe sinkt deine Provision um einen Prozentpunkt, höchstens fünf Stufen – bis zu 10 % (Free) bzw. 5 % (Pro). Mindestgebühr: 0,60 € (Free) bzw. 0,50 € (Pro). Kostenpflichtige Produkte ab 1,00 €.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-4">
              <Link
                to="/auth" search={{ mode: "signup" as const }}
                className="group inline-flex items-center gap-2 rounded-full bg-brand-ink px-7 py-3.5 text-base font-bold text-primary-foreground transition-transform hover:scale-105"
              >
                Shop eröffnen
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

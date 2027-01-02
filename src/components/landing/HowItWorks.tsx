import { ClipboardList, Eye, PackageOpen, ShieldCheck } from "lucide-react";
import { useI18n } from "@/lib/i18n";

const STEPS = [
  {
    icon: PackageOpen,
    title: "Paket wählen",
    text: "Vergleiche Basic, Standard und Premium und wähle das passende Paket.",
  },
  {
    icon: ClipboardList,
    title: "Briefing senden",
    text: "Beantworte die Fragen des Anbieters, damit klar ist, was du brauchst.",
  },
  {
    icon: Eye,
    title: "Lieferung prüfen",
    text: "Der Anbieter liefert innerhalb der angegebenen Lieferzeit.",
  },
  {
    icon: ShieldCheck,
    title: "Abnehmen",
    text: "Du prüfst die Arbeit und nimmst sie ab. Das Geld bleibt vorher 10 Tage in Treuhand.",
  },
];

export function HowItWorks() {
  const { t } = useI18n();
  return (
    <section id="so-funktionierts" className="mx-auto w-full max-w-[1920px] scroll-mt-24 px-4 py-10 sm:px-6 sm:py-14 lg:px-10 xl:px-12">
      <div className="rounded-[2rem] border border-border bg-card p-6 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-black text-brand-ink sm:text-3xl">{t("So funktioniert's")}</h2>
            <p className="mt-1 text-sm text-muted-foreground sm:text-base">{t("10 Tage Treuhand schützen dein Geld.")}</p>
          </div>
        </div>
        <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className="rounded-2xl border border-border bg-surface p-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    {index + 1}. {t(step.title)}
                  </span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{t(step.text)}</p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

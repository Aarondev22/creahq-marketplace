import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Check, Crown, Sparkles, Store } from "lucide-react";
import { fetchPlatformTaxMode } from "@/lib/platform-settings.functions";
import { PRO_MONTHLY_PRICE_LABEL, taxNotice } from "@/lib/tax-rules";
import { STORAGE_ADDON_PRICE_CENTS_PER_STEP, STORAGE_ADDON_STEP_GB } from "@/lib/listing-limits";
import { supabase } from "@/integrations/supabase/client";
import { isProActive } from "@/lib/shopTheme";
import { fetchSellerStatus, updateStorageAddon } from "@/lib/seller.functions";
import { StorageAddonPicker } from "@/components/StorageAddonPicker";

export const Route = createFileRoute("/pro")({
  head: () => ({
    meta: [
      { title: "CreaHQ Pro — Mehr Möglichkeiten für dein Service-Angebot" },
      { name: "description", content: "Vergleiche CreaHQ Free und Pro für Anbieter kreativer Services." },
      { property: "og:title", content: "CreaHQ Pro — Mehr Möglichkeiten für deinen Shop" },
      { property: "og:description", content: "Standard-Shop oder CreaHQ Pro mit HTML/CSS-Editor und Shop-Designs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://creahq.lovable.app/pro" }],
  }),
  component: ProPage,
});

const plans = [
  {
    name: "Free",
    price: "Kostenlos",
    description: "Alles, um deinen Shop aufzubauen und Service-Pakete zu verkaufen.",
    icon: Store,
    features: [
      "15 % + 0,40 € Provision pro Service-Verkauf",
      "Bis zu 20 Service-Angebote, ab 20 abgeschlossenen Verkäufen bis zu 40",
      "Bis zu 5 neue Service-Angebote pro Kalendertag",
      "1,5 GB Speicher gesamt pro Konto (alle Lieferdateien zusammen)",
      "Fünf Verkaufsstufen bis zur Mindestprovision von 10 %",
      "Bis zu 8 Bilder pro Service-Angebot",
      "Schaufenster mit Profilbild, Banner, Bio und Service-Angeboten",
      "Keine individuellen HTML/CSS-Shop-Bereiche",
    ],
    pro: false,
  },
  {
    name: "CreaHQ Pro",
    price: PRO_MONTHLY_PRICE_LABEL,
    period: "pro Monat",
    description: "Mehr Sichtbarkeit, 0 € CreaHQ-Schutzgebühr für dich und erweiterte Gestaltung.",
    icon: Crown,
    features: [
      "10 % + 0,30 € Provision pro Service-Verkauf",
      "Bis zu 50 Service-Angebote, ab 20 abgeschlossenen Verkäufen bis zu 70",
      "Bis zu 10 neue Service-Angebote pro Kalendertag",
      "20 GB Speicher gesamt pro Konto (alle Lieferdateien zusammen)",
      `Optional: +${STORAGE_ADDON_STEP_GB} GB Speicher für ${(STORAGE_ADDON_PRICE_CENTS_PER_STEP / 100).toFixed(2).replace(".", ",")} €/Monat (nur mit Pro)`,
      "CreaHQ-Schutzgebühr für Käufer: 0 € statt 3,2 % + 0,30 € pro Service-Kauf (gilt nicht für das Pro-Abo)",
      "Pro-Spotlight für bessere Sichtbarkeit in der Suche",
      "Bis zu 15 Bilder pro Service-Angebot",
      "HTML/CSS-Code-Editor und Live-Vorschau",
      "5 Designs mit einem Klick",
      "10 Animationen",
      "Bis zu 5 exklusive Shop-Badges",
      "Goldenes Pro-Badge am Shop",
      "Fünf Verkaufsstufen: −1 Prozentpunkt je 25 Verkäufe bis zur Mindestprovision von 5 %",
    ],
    pro: true,
  },
];

function ProPage() {
  const { data: taxMode = "kleinunternehmer" } = useQuery({
    queryKey: ["platform-tax-mode"],
    queryFn: () => fetchPlatformTaxMode(),
    staleTime: 5 * 60 * 1000,
  });
  const saveAddon = useServerFn(updateStorageAddon);
  const getSellerStatus = useServerFn(fetchSellerStatus);
  const [addon, setAddon] = useState<{ loaded: boolean; isPro: boolean; steps: number }>({ loaded: false, isPro: false, steps: 0 });
  const [savingAddon, setSavingAddon] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        if (active) setAddon({ loaded: true, isPro: false, steps: 0 });
        return;
      }
      const status = await getSellerStatus();
      if (!active) return;
      const pro = isProActive(status.isPro, status.proExpiresAt ?? null);
      setAddon({ loaded: true, isPro: pro, steps: pro ? status.extraStorageSteps : 0 });
    })().catch(() => { if (active) setAddon({ loaded: true, isPro: false, steps: 0 }); });
    return () => { active = false; };
  }, []);

  async function changeAddon(steps: number) {
    setSavingAddon(true);
    try {
      const result = await saveAddon({ data: { steps } });
      if (result.url) {
        window.location.assign(result.url);
        return;
      }
      setAddon((current) => ({ ...current, steps: result.steps }));
      toast.success(
        result.pausedListingIds.length
          ? `Speicher-Add-on gespeichert. ${result.pausedListingIds.length} Produkt(e) wurden wegen des Speicherlimits pausiert.`
          : "Speicher-Add-on gespeichert.",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Speicher-Add-on konnte nicht gespeichert werden.");
    } finally {
      setSavingAddon(false);
    }
  }
  return (
    <main className="page-shell py-12 sm:py-16">
      <header className="mx-auto max-w-2xl text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand">
          <Sparkles className="h-7 w-7" />
        </div>
        <h1 className="mt-5 font-display text-4xl font-black text-brand-ink sm:text-5xl">Der passende Plan für deine Services</h1>
        <p className="mt-3 text-base text-muted-foreground">Starte kostenlos und erweitere dein Angebot, wenn du mehr Gestaltung, Sichtbarkeit und 0 € Schutzgebühr für Käufer brauchst.</p>
        <p className="mt-2 text-sm text-muted-foreground">Service-Pakete mit Briefing, Lieferzeit, Überarbeitungen und 10 Tagen Treuhand sind in beiden Tarifen enthalten. Auszahlungen sind erst ab 18 Jahren oder mit Einwilligung der Erziehungsberechtigten möglich.</p>
      </header>

      <section aria-label="Tarife vergleichen" className="mt-10 grid gap-5 md:grid-cols-2">
        {plans.map((plan) => {
          const Icon = plan.icon;
          return (
            <article key={plan.name} className={`rounded-3xl border bg-card p-6 shadow-sm sm:p-8 ${plan.pro ? "border-brand ring-2 ring-brand/20" : "border-border"}`}>
              <div className="flex items-center gap-3">
                <span className={`grid h-12 w-12 place-items-center rounded-2xl ${plan.pro ? "bg-gold/20 text-gold-foreground" : "bg-brand-soft text-brand"}`}>
                  <Icon className="h-6 w-6" />
                </span>
                <div>
                  <h2 className="font-display text-xl font-black text-brand-ink">{plan.name}</h2>
                  <p className="text-sm text-muted-foreground">{plan.description}</p>
                </div>
              </div>
              <p className="mt-7 font-display text-3xl font-black text-brand-ink">
                {plan.price}
                {plan.period && <span className="ml-2 text-sm font-medium text-muted-foreground">{plan.period}</span>}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{taxNotice(taxMode)}</p>
              <ul className="mt-6 space-y-3">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2 text-sm text-brand-ink">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                    {feature}
                  </li>
                ))}
              </ul>
              {plan.pro && (
                <div className="mt-8">
                  <Link to="/redeem" className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-brand px-6 text-sm font-bold text-primary-foreground transition hover:bg-brand/90">
                    Aktionscode einlösen
                  </Link>
                  <p className="mt-3 text-center text-xs text-muted-foreground">Die direkte Pro-Zahlung ist wegen Wartungsarbeiten vorübergehend nicht verfügbar. Vorhandene Aktionscodes kannst du weiterhin einlösen.</p>
                </div>
              )}
            </article>
          );
        })}
      </section>

      {addon.loaded && addon.isPro && (
        <section className="mt-8">
          <StorageAddonPicker steps={addon.steps} onChange={(steps) => void changeAddon(steps)} disabled={savingAddon} />
        </section>
      )}
      {addon.loaded && addon.isPro && (
        <p className="mt-3 text-xs text-muted-foreground">
          Die Zahlung läuft als monatliches Stripe-Abo ohne Käuferschutz. Sinkst du auf weniger Schritte, zahlst du nicht weiter oder endet Pro, werden aktive Service-Angebote bei Überschreiten des Kontingents pausiert (größte zuerst) und nie sofort gelöscht.
        </p>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Auszahlungen sind erst ab 18 Jahren oder mit Einwilligung der Erziehungsberechtigten möglich. Ohne Nachweis werden Angebote pausiert und offene Zahlungen gegebenenfalls erstattet.
      </p>

      <section className="mt-8 rounded-3xl border border-brand/30 bg-gradient-to-br from-brand-soft via-card to-surface-warm p-6 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-black text-brand-ink sm:text-2xl">Mehr Speicher oder individuelle Extras?</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Größere Dateien, mehrere Shops oder eine eigene Lösung: Schreib uns über das Kontaktformular. Tarif-Anfragen werden als wichtig markiert.
            </p>
          </div>
          <Link
            to="/kontakt"
            search={{ topic: "anfrage" }}
            className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-full bg-brand px-6 text-sm font-bold text-primary-foreground transition hover:bg-brand/90"
          >
            Anfrage schreiben
          </Link>
        </div>
      </section>
    </main>
  );
}

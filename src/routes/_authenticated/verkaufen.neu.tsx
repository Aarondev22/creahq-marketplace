import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, ImagePlus, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PRODUCT_CATEGORIES } from "@/lib/categories";
import {
  fetchServiceListingForEdit,
  saveServiceListing,
} from "@/lib/services.functions";
import {
  SERVICE_TIERS,
  validateServicePackages,
  validateServiceRequirements,
  type ServicePackageInput,
  type ServiceRequirementInput,
  type ServiceTier,
} from "@/lib/service-rules";

export const Route = createFileRoute("/_authenticated/verkaufen/neu")({
  validateSearch: (search: Record<string, unknown>) => ({
    edit: typeof search.edit === "string" ? search.edit : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Service-Angebot erstellen — CreaHQ" },
      { name: "description", content: "Lege ein Service-Angebot mit Paketen, Briefing-Fragen, Lieferzeit und Überarbeitungen auf CreaHQ an." },
      { property: "og:title", content: "Service-Angebot erstellen — CreaHQ" },
      { property: "og:description", content: "Kreative Services mit Paketen, Briefing und Treuhand anbieten." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ServiceListingPage,
});

type PackageForm = {
  tier: ServiceTier;
  name: string;
  description: string;
  price: string;
  deliveryDays: string;
  revisions: string;
};

type RequirementForm = {
  question: string;
  required: boolean;
};

const TIER_LABEL: Record<ServiceTier, string> = {
  basic: "Basic",
  standard: "Standard",
  premium: "Premium",
};

function defaultPackage(tier: ServiceTier): PackageForm {
  return {
    tier,
    name: TIER_LABEL[tier],
    description: "",
    price: tier === "basic" ? "49.00" : tier === "standard" ? "99.00" : "199.00",
    deliveryDays: tier === "basic" ? "5" : tier === "standard" ? "7" : "10",
    revisions: tier === "basic" ? "1" : tier === "standard" ? "2" : "3",
  };
}

const SIGNED_URL_TTL = 60 * 60 * 24 * 365;

function ServiceListingPage() {
  const { edit: editId } = Route.useSearch();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(Boolean(editId));
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [packages, setPackages] = useState<PackageForm[]>([defaultPackage("basic")]);
  const [requirements, setRequirements] = useState<RequirementForm[]>([
    { question: "", required: true },
  ]);
  const [acceptedRules, setAcceptedRules] = useState(false);
  const [adultConfirmed, setAdultConfirmed] = useState(false);

  useEffect(() => {
    if (!editId) return;
    let active = true;
    fetchServiceListingForEdit({ data: { id: editId } })
      .then((listing) => {
        if (!active) return;
        if (!listing) {
          toast.error("Service-Angebot nicht gefunden oder keine Berechtigung.");
          navigate({ to: "/dashboard", search: { tab: "listings" }, replace: true });
          return;
        }
        setTitle(listing.title);
        setDescription(listing.description ?? "");
        setCategory(listing.category ?? "");
        setImages(listing.images ?? []);
        if (listing.packages.length) {
          setPackages(
            listing.packages
              .filter((pkg) => SERVICE_TIERS.includes(pkg.tier))
              .map((pkg) => ({
                tier: pkg.tier,
                name: pkg.name,
                description: pkg.description ?? "",
                price: (pkg.price_cents / 100).toFixed(2),
                deliveryDays: String(pkg.delivery_days),
                revisions: String(pkg.revisions),
              })),
          );
        }
        setRequirements(
          listing.requirements.length
            ? listing.requirements.map((req) => ({ question: req.question, required: req.required }))
            : [{ question: "", required: true }],
        );
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Angebot konnte nicht geladen werden."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [editId, navigate]);

  function updatePackage(tier: ServiceTier, patch: Partial<PackageForm>) {
    setPackages((current) => current.map((pkg) => (pkg.tier === tier ? { ...pkg, ...patch } : pkg)));
  }

  function toggleTier(tier: ServiceTier) {
    setPackages((current) => {
      if (current.some((pkg) => pkg.tier === tier)) {
        if (tier === "basic") return current;
        return current.filter((pkg) => pkg.tier !== tier);
      }
      return [...current, defaultPackage(tier)].sort(
        (a, b) => SERVICE_TIERS.indexOf(a.tier) - SERVICE_TIERS.indexOf(b.tier),
      );
    });
  }

  function updateRequirement(index: number, patch: Partial<RequirementForm>) {
    setRequirements((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function addRequirement() {
    if (requirements.length >= 8) {
      toast.error("Maximal 8 Briefing-Fragen.");
      return;
    }
    setRequirements((current) => [...current, { question: "", required: false }]);
  }

  function removeRequirement(index: number) {
    setRequirements((current) => current.filter((_, i) => i !== index));
  }

  async function submit() {
    if (!title.trim() || title.trim().length < 3) return toast.error("Bitte einen aussagekräftigen Titel angeben.");
    if (description.trim().length < 20) return toast.error("Beschreibe die Leistung mit mindestens 20 Zeichen.");
    if (!category) return toast.error("Bitte wähle eine Kategorie.");
    if (newFiles.length + images.length > 8) return toast.error("Maximal 8 Bilder pro Angebot.");
    if (!acceptedRules) return toast.error("Bitte akzeptiere die Verkaufsregeln.");
    if (!adultConfirmed) return toast.error("Bitte bestätige, dass du mindestens 18 Jahre alt bist oder eine Einwilligung deiner Erziehungsberechtigten vorliegt.");

    const packageInputs: ServicePackageInput[] = packages.map((pkg) => ({
      tier: pkg.tier,
      name: pkg.name,
      description: pkg.description,
      priceCents: Math.round(Number(pkg.price.replace(",", ".")) * 100),
      deliveryDays: Number(pkg.deliveryDays),
      revisions: Number(pkg.revisions),
    }));
    const packageError = validateServicePackages(packageInputs);
    if (packageError) return toast.error(packageError);

    const requirementInputs: ServiceRequirementInput[] = requirements
      .filter((item) => item.question.trim())
      .map((item) => ({ question: item.question.trim(), required: item.required }));
    const requirementError = validateServiceRequirements(requirementInputs);
    if (requirementError) return toast.error(requirementError);

    setSaving(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Bitte melde dich erneut an.");
      const uploaded: string[] = [];
      for (const file of newFiles.slice(0, 8 - images.length)) {
        const path = `${auth.user.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
        const { error: upErr } = await supabase.storage.from("listing-covers").upload(path, file, { upsert: false });
        if (upErr) throw upErr;
        const { data: signed } = await supabase.storage.from("listing-covers").createSignedUrl(path, SIGNED_URL_TTL);
        if (signed?.signedUrl) uploaded.push(signed.signedUrl);
      }
      const result = await saveServiceListing({
        data: {
          id: editId ?? null,
          title,
          description,
          category,
          images: [...images, ...uploaded],
          packages: packageInputs,
          requirements: requirementInputs,
          acceptedRules,
          adultConfirmed,
        },
      });
      toast.success(editId ? "Änderungen gespeichert." : "Dein Service-Angebot ist online.");
      navigate({ to: "/dashboard", search: { tab: "listings" } });
      void result;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Speichern fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="page-shell py-20 text-center text-sm text-muted-foreground">Angebot wird geladen …</div>;
  }

  return (
    <div className="page-shell max-w-4xl pb-24 pt-8">
      <Link
        to="/dashboard"
        search={{ tab: "listings" }}
        className="inline-flex items-center gap-2 rounded-full bg-brand-soft px-4 py-2.5 text-sm font-bold text-brand-ink hover:bg-brand hover:text-primary-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Zum Dashboard
      </Link>
      <h1 className="mt-5 font-display text-4xl font-black text-brand-ink">
        {editId ? "Service-Angebot bearbeiten" : "Neues Service-Angebot"}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Pakete, Briefing-Fragen und Lieferzeiten festlegen. Käufer bezahlen über CreaHQ und starten mit dem Briefing die Lieferfrist.
      </p>

      <div className="mt-6 space-y-6">
        <section className="rounded-3xl border border-border bg-card p-6">
          <h2 className="font-display text-xl font-black text-brand-ink">Grunddaten</h2>
          <div className="mt-4 space-y-4">
            <label className="block text-sm font-bold text-brand-ink">
              Titel
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={140}
                className="mt-1.5 min-h-11 w-full rounded-2xl border border-border bg-background px-4 text-sm text-brand-ink focus:border-brand focus:outline-none"
              />
            </label>
            <label className="block text-sm font-bold text-brand-ink">
              Kategorie
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-2xl border border-border bg-background px-4 text-sm text-brand-ink focus:border-brand focus:outline-none"
              >
                <option value="">Bitte wählen</option>
                {PRODUCT_CATEGORIES.map((item) => (
                  <option key={item.slug} value={item.label}>{item.label}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-bold text-brand-ink">
              Beschreibung
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={5}
                maxLength={5000}
                className="mt-1.5 w-full rounded-2xl border border-border bg-background px-4 py-3 text-sm text-brand-ink focus:border-brand focus:outline-none"
              />
            </label>
            <div>
              <p className="text-sm font-bold text-brand-ink">Bilder (optional)</p>
              {images.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {images.map((src, index) => (
                    <div key={`${src}-${index}`} className="flex items-center gap-2 rounded-2xl border border-border p-2">
                      <img src={src} alt="" className="h-12 w-12 rounded-xl object-cover" />
                      <button
                        type="button"
                        onClick={() => setImages((current) => current.filter((_, i) => i !== index))}
                        className="text-xs font-bold text-destructive hover:underline"
                      >
                        Entfernen
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-bold text-brand-ink hover:border-brand">
                <ImagePlus className="h-4 w-4" /> Bilder hinzufügen
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={(event) => {
                    setNewFiles((current) => [...current, ...Array.from(event.target.files ?? [])].slice(0, 8 - images.length));
                    event.target.value = "";
                  }}
                />
              </label>
              {newFiles.length > 0 && (
                <p className="mt-2 text-xs text-muted-foreground">{newFiles.length} neue Datei(en) ausgewählt.</p>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-3xl border border-border bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-black text-brand-ink">Pakete</h2>
              <p className="text-sm text-muted-foreground">Basic ist Pflicht. Standard und Premium kannst du ergänzen.</p>
            </div>
            <div className="flex gap-2">
              {SERVICE_TIERS.map((tier) => {
                const active = packages.some((pkg) => pkg.tier === tier);
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => toggleTier(tier)}
                    className={`min-h-10 rounded-full border px-4 text-xs font-bold ${
                      active ? "border-brand bg-brand text-primary-foreground" : "border-border text-brand-ink hover:border-brand"
                    }`}
                  >
                    {TIER_LABEL[tier]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 space-y-4">
            {packages.map((pkg) => (
              <div key={pkg.tier} className="rounded-2xl border border-border bg-background p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-black uppercase tracking-wide text-brand">{TIER_LABEL[pkg.tier]}</h3>
                  {pkg.tier !== "basic" && (
                    <button
                      type="button"
                      onClick={() => toggleTier(pkg.tier)}
                      className="text-xs font-bold text-destructive hover:underline"
                    >
                      Entfernen
                    </button>
                  )}
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-bold text-brand-ink sm:col-span-2">
                    Paketname
                    <input
                      value={pkg.name}
                      onChange={(event) => updatePackage(pkg.tier, { name: event.target.value })}
                      maxLength={60}
                      className="mt-1 min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm font-normal"
                    />
                  </label>
                  <label className="text-xs font-bold text-brand-ink sm:col-span-2">
                    Kurzbeschreibung
                    <textarea
                      value={pkg.description}
                      onChange={(event) => updatePackage(pkg.tier, { description: event.target.value })}
                      rows={2}
                      maxLength={800}
                      className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm font-normal"
                    />
                  </label>
                  <label className="text-xs font-bold text-brand-ink">
                    Preis in € (ab 1,00 €)
                    <input
                      value={pkg.price}
                      onChange={(event) => updatePackage(pkg.tier, { price: event.target.value })}
                      inputMode="decimal"
                      className="mt-1 min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm font-normal"
                    />
                  </label>
                  <label className="text-xs font-bold text-brand-ink">
                    Lieferzeit in Tagen
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={pkg.deliveryDays}
                      onChange={(event) => updatePackage(pkg.tier, { deliveryDays: event.target.value })}
                      className="mt-1 min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm font-normal"
                    />
                  </label>
                  <label className="text-xs font-bold text-brand-ink">
                    Überarbeitungen
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={pkg.revisions}
                      onChange={(event) => updatePackage(pkg.tier, { revisions: event.target.value })}
                      className="mt-1 min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm font-normal"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-3xl border border-border bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-black text-brand-ink">Briefing-Fragen</h2>
              <p className="text-sm text-muted-foreground">Diese Fragen beantwortet der Käufer nach dem Kauf. Mindestens eine Frage ist Pflicht.</p>
            </div>
            <button
              type="button"
              onClick={addRequirement}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-bold text-brand-ink hover:border-brand"
            >
              <Plus className="h-4 w-4" /> Frage hinzufügen
            </button>
          </div>
          <div className="mt-4 space-y-3">
            {requirements.map((item, index) => (
              <div key={index} className="flex flex-wrap items-start gap-3 rounded-2xl border border-border bg-background p-3">
                <textarea
                  value={item.question}
                  onChange={(event) => updateRequirement(index, { question: event.target.value })}
                  rows={2}
                  maxLength={300}
                  placeholder={`Frage ${index + 1}`}
                  className="min-w-[12rem] flex-1 rounded-xl border border-border bg-card px-3 py-2 text-sm text-brand-ink"
                />
                <label className="flex items-center gap-2 text-xs font-bold text-brand-ink">
                  <input
                    type="checkbox"
                    checked={item.required}
                    onChange={(event) => updateRequirement(index, { required: event.target.checked })}
                    className="h-4 w-4 accent-brand"
                  />
                  Pflicht
                </label>
                {requirements.length > 1 && (
                  <button
                    type="button"
                    aria-label="Frage entfernen"
                    onClick={() => removeRequirement(index)}
                    className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3 rounded-3xl border border-border bg-card p-6">
          <label className="flex items-start gap-2.5 text-sm text-brand-ink">
            <input
              type="checkbox"
              checked={acceptedRules}
              onChange={(event) => setAcceptedRules(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
            />
            <span>Ich akzeptiere die Verkaufsregeln und die Gebühren von CreaHQ.</span>
          </label>
          <label className="flex items-start gap-2.5 text-sm text-brand-ink">
            <input
              type="checkbox"
              checked={adultConfirmed}
              onChange={(event) => setAdultConfirmed(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
            />
            <span>
              Ich bestätige, dass ich mindestens 18 Jahre alt bin oder eine Einwilligung meiner Erziehungsberechtigten vorliegt.
            </span>
          </label>
          <button
            type="button"
            onClick={submit}
            disabled={saving}
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editId ? "Änderungen speichern" : "Angebot veröffentlichen"}
          </button>
        </section>
      </div>
    </div>
  );
}

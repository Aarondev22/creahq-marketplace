import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, queryOptions } from "@tanstack/react-query";
import {
  Heart,
  Share2,
  Shield,
  Truck,
  Download,
  MessageCircle,
  Star,
  Package,
  TriangleAlert,
  ShieldCheck,
  CheckCircle2,
  Crown,
  Upload,
} from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  fetchListingById,
  type ListingDetail,
} from "@/lib/listings.functions";
import { startConversation } from "@/lib/chat.functions";
import { useCart } from "@/lib/cart";
import { toast } from "sonner";
import { ReportButton } from "@/components/ReportButton";
import { recordCreatorAnalytics } from "@/lib/creator-analytics";
import { createListingSubscriptionCheckout } from "@/lib/subscriptions.functions";
import { fetchPublicLaunchSettings } from "@/lib/platform-settings.functions";
import { externalDownloadNotice } from "@/lib/external-links";
import { validateBuyerPriceCents } from "@/lib/launch-rules";
import { buyerProtectionFeeCents, parseTipInputCents, validateTipCents } from "@/lib/fees";
import { paymentClarity } from "@/lib/payment-clarity";
import {
  normalizeLicenseType,
  priceForLicense,
  type LicenseType,
} from "@/lib/license-pricing";
import { formatFileSize } from "@/lib/format";
import { stockStatus } from "@/lib/tax-rules";
import { ListingGallery } from "@/components/listing/Gallery";
import { ListingReviews } from "@/components/listing/ListingReviews";
import { SellerBox } from "@/components/listing/SellerBox";
import { RelatedRails } from "@/components/listing/RelatedRails";
import { LicenseSelector } from "@/components/listing/LicenseSelector";
import { FreeTipDialog, type TipChoice } from "@/components/listing/FreeTipDialog";
import { ShareDialog } from "@/components/ShareDialog";

const listingQuery = (id: string) =>
  queryOptions({
    queryKey: ["listing", id],
    queryFn: () => fetchListingById({ data: { id } }),
    staleTime: 0,
    retry: false,
  });

export const Route = createFileRoute("/listing/$id")({
  loader: async ({ params, context }) => {
    await context.queryClient.prefetchQuery(listingQuery(params.id)).catch(() => {});
  },
  head: () => ({
    meta: [
      { title: "Listing — CreaHQ" },
      { name: "description", content: "Listing-Details auf CreaHQ." },
      { property: "og:title", content: "Listing — CreaHQ" },
      { property: "og:description", content: "Listing-Details auf CreaHQ." },
      { property: "og:type", content: "product" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ListingPage,
  errorComponent: ({ error }) => (
    <div className="p-10 text-center text-sm text-muted-foreground">{(error as Error).message}</div>
  ),
  notFoundComponent: () => (
    <div className="p-10 text-center text-sm text-muted-foreground">Produkt nicht gefunden oder derzeit nicht öffentlich verfügbar.</div>
  ),
});

function ListingPage() {
  const { id } = Route.useParams();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);
  return <RealListing id={id} />;
}

function RealListing({ id }: { id: string }) {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);
  const { data, error, isError, isFetching } = useQuery({
    ...listingQuery(id),
    refetchOnMount: "always",
  });
  if (isError) {
    return <div className="page-shell py-20 text-center text-sm text-muted-foreground">{(error as Error).message}</div>;
  }
  if (!data && (!hydrated || isFetching)) {
    return <div className="page-shell py-20 text-center text-sm text-muted-foreground">Produkt wird geladen …</div>;
  }
  if (!data) {
    return <div className="page-shell py-20 text-center text-sm text-muted-foreground">Produkt nicht gefunden oder derzeit nicht öffentlich verfügbar.</div>;
  }
  return <ListingView l={data} />;
}

function ListingView({
  l,
}: {
  l: NonNullable<Awaited<ReturnType<typeof fetchListingById>>>;
}) {
  const navigate = useNavigate();
  const { addItem } = useCart();
  const [isFav, setIsFav] = useState(false);
  const [favId, setFavId] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [fileInfo, setFileInfo] = useState<{ name: string; size?: number }[]>([]);
  const [buyerPrice, setBuyerPrice] = useState((l.price_cents / 100).toFixed(2));
  const [subscriptionBusy, setSubscriptionBusy] = useState(false);
  const [licenseType, setLicenseType] = useState<LicenseType>("standard");
  const [freeTipOpen, setFreeTipOpen] = useState(false);
  const [tipChoice, setTipChoice] = useState<TipChoice>(0);
  const [customTip, setCustomTip] = useState("");
  const [tipError, setTipError] = useState<string | null>(null);
  const buyerPriceCents = Math.round(Number(buyerPrice.replace(",", ".")) * 100);
  const buyerPriceError = l.price_model === "pwyw"
    ? validateBuyerPriceCents(l.price_cents, buyerPriceCents)
    : null;
  const commercialSurcharge = l.has_commercial_license ? Math.max(0, l.commercial_price_cents) : 0;
  const selectedPriceCents = priceForLicense({
    basePriceCents: l.price_model === "pwyw" ? buyerPriceCents : l.price_cents,
    licenseType,
    hasCommercialLicense: l.has_commercial_license,
    commercialPriceCents: l.commercial_price_cents,
  }) ?? l.price_cents;
  const subscriptionPriceCents = selectedPriceCents;
  const subscriptionProtectionCents = l.billing_interval === "monthly"
    ? buyerProtectionFeeCents(subscriptionPriceCents)
    : 0;
  const isFreeOffer = l.billing_interval !== "monthly" && selectedPriceCents === 0 && l.kind === "digital";
  const stock = stockStatus(l.stock);
  const soldOut = !stock.canBuy;
  const clarity = paymentClarity(l.price_model, l.billing_interval);
  const externalDownloadUrl = l.external_download_url;
  const { data: launchSettings } = useQuery({
    queryKey: ["public-launch-settings"],
    queryFn: () => fetchPublicLaunchSettings(),
    staleTime: 60 * 1000,
  });
  const launchNoticeEnabled = Boolean(launchSettings?.launchNoticeEnabled);

  useEffect(() => {
    setBuyerPrice((l.price_cents / 100).toFixed(2));
    setLicenseType("standard");
  }, [l.id, l.price_cents]);

  useEffect(() => {
    void recordCreatorAnalytics("listing_view", l.id).catch((error: unknown) => {
      console.warn("Produktaufruf konnte nicht erfasst werden.", error);
    });
  }, [l.id]);

  const gallery = (l.images ?? []).filter(Boolean);
  const allImages = gallery.length > 0 ? gallery : l.cover_url ? [l.cover_url] : [];
  const [activeImg, setActiveImg] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data } = await supabase
        .from("favorites")
        .select("id")
        .eq("user_id", u.user.id)
        .eq("listing_id", l.id)
        .maybeSingle();
      if (!active) return;
      setFavId(data?.id ?? null);
      setIsFav(Boolean(data));
    })();
    return () => {
      active = false;
    };
  }, [l.id]);

  useEffect(() => {
    let active = true;
    supabase
      .rpc("public_listing_file_info", { _listing_id: l.id })
      .then(({ data }) => {
        if (!active) return;
        setFileInfo((data ?? []).map((f) => ({ name: f.file_name, size: f.size_bytes ?? undefined })));
      });
    return () => { active = false; };
  }, [l.id]);

  function handleAddToCart(priceCents = selectedPriceCents, selectedLicense: LicenseType = licenseType) {
    if (soldOut) {
      toast.error("Dieses Produkt ist ausverkauft.");
      return;
    }
    void recordCreatorAnalytics("cart_add", l.id).catch((error: unknown) => {
      console.warn("Warenkorb-Aktion konnte nicht erfasst werden.", error);
    });
    addItem({
      id: l.id,
      title: l.title,
      price_cents: priceCents,
      ...(l.price_model === "pwyw" ? { base_price_cents: buyerPriceCents } : {}),
      cover_url: l.cover_url,
      kind: l.kind,
      price_model: l.price_model,
      billing_interval: l.billing_interval,
      license_type: normalizeLicenseType(selectedLicense),
    });
    toast.success("In den Warenkorb gelegt!");
  }

  async function handleSubscribe() {
    if (soldOut) {
      toast.error("Dieses Produkt ist ausverkauft.");
      return;
    }
    if (buyerPriceError) {
      toast.error(buyerPriceError);
      return;
    }
    setSubscriptionBusy(true);
    try {
      const result = await createListingSubscriptionCheckout({
        data: {
          listingId: l.id,
          licenseType,
          ...(l.price_model === "pwyw" ? { unitPriceCents: buyerPriceCents } : {}),
        },
      });
      window.location.assign(result.url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Das Abo konnte nicht gestartet werden.");
      setSubscriptionBusy(false);
    }
  }

  function openFreeTip() {
    setTipChoice(0);
    setCustomTip("");
    setTipError(null);
    setFreeTipOpen(true);
  }

  function continueWithTip() {
    const tipCents = tipChoice === "custom" ? parseTipInputCents(customTip) : tipChoice;
    if (tipCents === null) {
      setTipError("Bitte einen gültigen Betrag mit höchstens zwei Nachkommastellen angeben.");
      return;
    }
    const tipValidation = validateTipCents(tipCents);
    if (tipValidation) {
      setTipError(tipValidation);
      return;
    }
    void recordCreatorAnalytics("cart_add", l.id).catch((error: unknown) => {
      console.warn("Warenkorb-Aktion konnte nicht erfasst werden.", error);
    });
    addItem({
      id: l.id,
      title: l.title,
      price_cents: 0,
      ...(l.price_model === "pwyw" ? { base_price_cents: 0 } : {}),
      cover_url: l.cover_url,
      kind: l.kind,
      price_model: l.price_model,
      billing_interval: "one_time",
      license_type: "standard",
      tip_cents: tipCents,
    });
    setFreeTipOpen(false);
    toast.success(tipCents > 0 ? "Trinkgeld hinzugefügt – schließe den Checkout ab." : "Kostenlos in den Warenkorb gelegt.");
    navigate({ to: "/warenkorb" });
  }

  function fileExtension(fileName: string) {
    const extension = fileName.includes(".") ? fileName.split(".").pop()?.toUpperCase() : "";
    const labels: Record<string, string> = {
      ZIP: "ZIP-Archiv",
      RAR: "RAR-Archiv",
      "7Z": "7Z-Archiv",
      STL: "STL 3D-Druckdatei",
      OBJ: "OBJ 3D-Datei",
      BLEND: "Blender-Projekt",
      PDF: "PDF-Dokument",
      PNG: "PNG-Bild",
      JPG: "JPG-Bild",
      JPEG: "JPEG-Bild",
      SVG: "SVG-Grafik",
      MP3: "MP3-Audio",
      WAV: "WAV-Audio",
      MIDI: "MIDI-Audio",
      EPUB: "EPUB-eBook",
    };
    return extension ? labels[extension] ?? `${extension}-Datei` : "Datei";
  }

  async function handleFavorite() {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) {
      toast.error("Melde dich an, um zu favorisieren.");
      navigate({ to: "/auth", search: { mode: "signin" as const } });
      return;
    }
    if (isFav && favId) {
      const { error } = await supabase.from("favorites").delete().eq("id", favId);
      if (error) return toast.error(error.message);
      setIsFav(false);
      setFavId(null);
      toast.success("Aus Favoriten entfernt");
    } else {
      const { data, error } = await supabase
        .from("favorites")
        .insert({ user_id: u.user.id, listing_id: l.id })
        .select("id")
        .single();
      if (error) return toast.error(error.message);
      setIsFav(true);
      setFavId(data.id);
      toast.success("Zu Favoriten hinzugefügt!");
    }
  }

  async function handleOpenChat(withOffer = false) {
    try {
      const convId = await startConversation({ data: { listingId: l.id } });
      if (withOffer) {
        navigate({ to: "/nachrichten", search: { c: convId, offer: 1 } });
      } else {
        navigate({ to: "/nachrichten", search: { c: convId, offer: undefined } });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Chat konnte nicht geöffnet werden");
    }
  }

  function handleShare() {
    setShareOpen(true);
  }

  const isDigital = l.kind === "digital";
  const shippingLabel = isDigital
    ? "Kein Versand — sofort verfügbar"
    : l.shipping_mode === "extra"
      ? `${(l.shipping_price_cents / 100).toFixed(2)} € Versand`
      : "Versand inklusive";

  return (
    <div className="relative page-shell grid gap-8 py-9 sm:py-12 lg:grid-cols-2">
      {!l.is_public && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 lg:col-span-2 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
        >
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <p>{previewNotice(l)}</p>
        </div>
      )}
      <span className="paint-splash -right-24 top-16 rotate-[20deg] bg-paint-sun/15" aria-hidden="true" />
      <ListingGallery
        images={allImages}
        title={l.title}
        activeIndex={activeImg}
        onActiveChange={setActiveImg}
      />

      <div>
        <div className="flex flex-wrap items-center gap-2">
          {l.category && (
            <span className="inline-block rounded-lg bg-brand-soft px-3 py-1 text-xs font-bold uppercase tracking-wide text-brand">
              {l.category}
            </span>
          )}
           <span className="inline-block rounded-lg border border-border bg-card px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
            {isDigital ? "Digital" : "Physisch"}
          </span>
          <span className="inline-block rounded-lg bg-brand px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-primary-foreground">
            {clarity.badge}
          </span>
        </div>

         <h1 className="mt-2 font-display text-4xl font-extrabold text-brand-ink">{l.title}</h1>
        {l.download_count > 5 && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Download className="h-3.5 w-3.5 text-brand" /> Über {l.download_count} Mal heruntergeladen
          </p>
        )}
        {l.seller && <SellerBox seller={l.seller} />}
        {l.seller?.is_founding_creator && (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-gold/20 px-3 py-1 text-[11px] font-black text-gold-foreground">
            <Crown className="h-3.5 w-3.5" /> Founding Creator
          </p>
        )}

        <ListingReviews listingId={l.id} />
        <div className="mt-3"><ReportButton targetType="listing" targetId={l.id} label="Produkt melden" /></div>

        <p className="mt-6 whitespace-pre-line text-sm leading-relaxed text-foreground/80">
          {l.description}
        </p>

         <dl className="creative-panel mt-6 grid grid-cols-2 gap-4 rounded-2xl p-4 text-sm">
          <Detail
            icon={isDigital ? <Download className="h-3.5 w-3.5" /> : <Package className="h-3.5 w-3.5" />}
            label="Typ"
            value={isDigital ? "Digital" : "Physisch"}
          />
          <Detail
            icon={<Truck className="h-3.5 w-3.5" />}
            label={isDigital ? "Lieferung" : "Versand"}
            value={shippingLabel}
          />
          <Detail icon={<Shield className="h-3.5 w-3.5" />} label="Käuferschutz" value="Über CreaHQ" />
          <Detail icon={<MessageCircle className="h-3.5 w-3.5" />} label="Support" value="Direkt vom Creator" />
          {!isDigital && l.shipping_carrier && <Detail icon={<Truck className="h-3.5 w-3.5" />} label="Dienstleister" value={l.shipping_carrier} />}
          {!isDigital && l.processing_time && <Detail icon={<Package className="h-3.5 w-3.5" />} label="Bearbeitungszeit" value={l.processing_time} />}
          {l.location && <Detail icon={<Package className="h-3.5 w-3.5" />} label="Ort" value={l.location} />}
          {l.condition && <Detail icon={<Star className="h-3.5 w-3.5" />} label="Zustand" value={l.condition} />}
          <Detail
            icon={<Package className="h-3.5 w-3.5" />}
            label="Verfügbarkeit"
            value={stock.label}
          />
        </dl>

        <div className="mt-8 flex items-end gap-4">
           <div className="font-display text-4xl font-extrabold text-brand">
            {l.price_model === "pwyw" ? "ab " : ""}
            {(selectedPriceCents / 100).toFixed(2)} €
            {clarity.priceSuffix}
          </div>
        </div>
        {clarity.note && <p className="mt-1 text-xs font-semibold text-muted-foreground">{clarity.note}</p>}
        {licenseType === "commercial" && l.has_commercial_license && (
          <p className="mt-1 text-xs text-muted-foreground">
            Basispreis {(l.price_cents / 100).toFixed(2)} € + gewerbliche Lizenz {(commercialSurcharge / 100).toFixed(2)} €
          </p>
        )}
        {l.price_model === "pwyw" && (
          <div className="mt-4 max-w-sm">
            <label htmlFor="buyer-price" className="mb-1.5 block text-sm font-bold text-brand-ink">Dein Wunschpreis{l.billing_interval === "monthly" ? " pro Monat" : ""}</label>
            <div className="flex items-center gap-2">
              <input
                id="buyer-price"
                type="number"
                min={(l.price_cents / 100).toFixed(2)}
                step="0.01"
                value={buyerPrice}
                onChange={(event) => setBuyerPrice(event.target.value)}
                className="min-h-12 w-full rounded-xl border border-border bg-background px-4 text-base font-semibold focus:border-brand focus:outline-none"
              />
              <span className="font-bold text-muted-foreground">€{l.billing_interval === "monthly" ? " / Monat" : ""}</span>
            </div>
            {buyerPriceError && <p role="alert" className="mt-1 text-xs font-semibold text-destructive">{buyerPriceError}</p>}
            <p className="mt-1 text-xs text-muted-foreground">Mindestbetrag: {(l.price_cents / 100).toFixed(2)} €{l.billing_interval === "monthly" ? " pro Monat" : ""}. Du kannst freiwillig mehr zahlen.</p>
          </div>
        )}
        {l.billing_interval === "monthly" && (
          <p className="mt-2 text-xs text-muted-foreground">
            Monatlich: {((subscriptionPriceCents + subscriptionProtectionCents) / 100).toFixed(2)} € gesamt inkl. Käuferschutz. Jederzeit kündbar.
          </p>
        )}
        {isDigital && (
          <p className="mt-1 text-xs font-medium text-muted-foreground">
            Endpreis (digitale Bereitstellung) · Keine MwSt.-Ausweisung gem. § 19 UStG
          </p>
        )}

        {l.is_public && (
          <LicenseSelector
            licenseType={licenseType}
            onChange={setLicenseType}
            hasCommercialLicense={l.has_commercial_license}
            standardPriceCents={l.price_model === "pwyw" ? buyerPriceCents : l.price_cents}
            commercialPriceCents={
              (l.price_model === "pwyw" ? buyerPriceCents : l.price_cents) + commercialSurcharge
            }
            standardText={l.license_standard_text}
            commercialText={l.license_commercial_text}
            priceSuffix={clarity.priceSuffix}
          />
        )}

        <div className="mt-6 flex flex-wrap gap-2">
          {isDigital && externalDownloadUrl && (
            <div className="w-full rounded-2xl border border-gold/50 bg-gold/10 p-4 text-xs">
              <div className="flex items-start gap-2.5">
                <Download className="mt-0.5 h-4 w-4 shrink-0 text-gold-foreground" />
                <div>
                  <p className="font-bold text-brand-ink">{externalDownloadNotice(externalDownloadUrl)}</p>
                  <p className="mt-1 text-muted-foreground">Der Download-Link wird nach dem Kauf in deinem Dashboard bereitgestellt. Bei Problemen kannst du direkt „Link funktioniert nicht?“ melden.</p>
                </div>
              </div>
            </div>
          )}
          {isDigital && fileInfo.length > 0 && (
            <div className="w-full rounded-2xl border border-border bg-surface p-4 text-xs">
              <div className="font-bold uppercase tracking-widest text-brand">Spezifikationen</div>
              <dl className="mt-2.5 grid gap-2 sm:grid-cols-3">
                <div>
                  <dt className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Dateiformat</dt>
                  <dd className="mt-0.5 font-semibold text-brand-ink">
                    {[...new Set(fileInfo.map((file) => file.name.split(".").pop()?.toUpperCase() || "DATEI"))].join(", ")}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Dateigröße</dt>
                  <dd className="mt-0.5 font-semibold text-brand-ink">
                    {[formatTotalSize(fileInfo), `${fileInfo.length} ${fileInfo.length === 1 ? "Datei" : "Dateien"}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </dd>
                </div>
                {l.compatibility && (
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Kompatibel mit</dt>
                    <dd className="mt-0.5 break-words font-semibold text-brand-ink">{l.compatibility}</dd>
                  </div>
                )}
              </dl>
              <div className="mt-4 font-bold uppercase tracking-widest text-brand">Das ist im Paket enthalten</div>
              <ul className="mt-2 flex flex-col gap-1.5">
                {fileInfo.map((file) => (
                  <li key={file.name} className="flex items-start gap-2 text-brand-ink">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
                    <span className="min-w-0 break-words">
                      {fileExtension(file.name)}{formatFileSize(file.size) ? ` · ${formatFileSize(file.size)}` : ""}
                      <span className="block truncate text-[10px] text-muted-foreground">{file.name}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {launchNoticeEnabled ? (
            <Link
              to="/verkaufen/neu"
              search={{ edit: undefined }}
              className="inline-flex min-w-[200px] flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3.5 text-center text-base font-bold text-primary-foreground brand-glow transition-transform hover:-translate-y-0.5"
            >
              <Upload className="h-5 w-5" /> Verkaufsstart in wenigen Tagen – jetzt Produkt hochladen
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (!l.is_public) return;
                if (l.billing_interval === "monthly") {
                  void handleSubscribe();
                } else if (isFreeOffer) {
                  openFreeTip();
                } else {
                  handleAddToCart(selectedPriceCents, licenseType);
                }
              }}
              disabled={!l.is_public || subscriptionBusy || Boolean(buyerPriceError) || soldOut}
               className="min-w-[200px] flex-1 rounded-xl bg-brand px-6 py-3.5 text-base font-bold text-primary-foreground brand-glow transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {!l.is_public
                ? "Vorschau – nicht käuflich"
                : soldOut
                  ? "Ausverkauft"
                : subscriptionBusy
                  ? "Abo wird vorbereitet …"
                  : l.billing_interval === "monthly"
                    ? `Jetzt abonnieren für ${((subscriptionPriceCents + subscriptionProtectionCents) / 100).toFixed(2)} € / Monat`
                    : isFreeOffer
                      ? "In den Warenkorb · Kostenlos"
                      : l.price_model === "pwyw"
                          ? `Wunschpreis · ${((buyerPriceCents || 0) / 100).toFixed(2)} € · in den Warenkorb`
                          : `In den Warenkorb · ${(selectedPriceCents / 100).toFixed(2)} €`}
            </button>
          )}
          <button
            type="button"
            onClick={handleFavorite}
            aria-label="Favorisieren"
            title={isFav ? "Aus Favoriten entfernen" : "Favorisieren"}
            className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-border bg-card text-brand-ink transition-colors hover:border-brand hover:text-brand"
          >
            <Heart className={`h-5 w-5 ${isFav ? "fill-red-500 text-red-500" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => handleOpenChat()}
            aria-label="Chat mit Verkäufer"
            title="Chat mit Verkäufer"
            className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-border bg-card text-brand-ink transition-colors hover:border-brand hover:text-brand"
          >
            <MessageCircle className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={handleShare}
            aria-label="Teilen"
            title="Teilen"
            className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-border bg-card text-brand-ink transition-colors hover:border-brand hover:text-brand"
          >
            <Share2 className="h-5 w-5" />
          </button>
        </div>

        {isDigital && (
          <div className="mt-3 flex items-start gap-3 rounded-2xl border border-brand/30 bg-brand-soft/40 p-3.5">
            <Download className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            <div className="min-w-0 text-xs leading-relaxed">
              <p className="font-bold text-brand-ink">Sofort nach Zahlung verfügbar</p>
              <p className="text-muted-foreground">Kein Versand · Lebenslanger Zugriff über dein Konto</p>
            </div>
          </div>
        )}
        {l.seller?.tax_status === "business" && l.seller.business_address && (
          <div className="mt-3 rounded-2xl border border-border bg-card p-3.5 text-xs leading-relaxed">
            <p className="font-bold uppercase tracking-widest text-muted-foreground">Anbieter-Informationen</p>
            {l.seller.business_name && <p className="mt-1 font-bold text-brand-ink">{l.seller.business_name}</p>}
            <p className="whitespace-pre-line text-muted-foreground">{[l.seller.business_name, l.seller.business_address].filter(Boolean).join("\n")}</p>
          </div>
        )}
        <div className="mt-2 flex items-start gap-3 rounded-2xl border border-border bg-card p-3.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          <div className="min-w-0 text-xs leading-relaxed">
            <p className="font-bold text-brand-ink">10 Tage CreaHQ-Käuferschutz &amp; sichere Stripe-Zahlung</p>
            <p className="text-muted-foreground">Dein Geld bleibt geschützt, bis du zufrieden bist.</p>
          </div>
        </div>
      </div>

      <RelatedRails
        id={l.id}
        sellerId={l.seller_id}
        category={l.category}
        sellerName={l.seller?.display_name ?? "diesem Shop"}
        sellerHandle={l.seller?.handle}
      />
      <FreeTipDialog
        open={freeTipOpen}
        onOpenChange={setFreeTipOpen}
        freeBusy={false}
        tipChoice={tipChoice}
        onTipChoiceChange={setTipChoice}
        customTip={customTip}
        onCustomTipChange={setCustomTip}
        tipError={tipError}
        onTipErrorClear={() => setTipError(null)}
        onContinue={continueWithTip}
      />
      <ShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        target={{
          kind: "product",
          title: l.title,
          imageUrl: l.cover_url,
          path: `/listing/${l.id}`,
          shareText: `Schau dir ${l.title} auf CreaHQ an:`,
        }}
      />
    </div>
  );
}

function formatTotalSize(files: { size?: number }[]): string {
  const total = files.reduce((sum, file) => sum + (file.size ?? 0), 0);
  return total > 0 ? formatFileSize(total) : "";
}

function previewNotice(l: ListingDetail): string {
  if (l.preview_state === "gesperrt" || l.moderation_status === "rejected" || l.status === "suspended") {
    return "Admin-Vorschau: Dieses Produkt wurde vom Admin gesperrt.";
  }
  if (l.preview_state === "in_pruefung" || l.moderation_status === "pending") {
    return "Admin-Vorschau: Dieses Produkt wird noch geprüft und ist für normale Besucher nicht sichtbar.";
  }
  if (l.status === "paused" || l.status === "draft") {
    return l.moderation_note === "admin_paused"
      ? "Admin-Vorschau: Dieses Produkt wurde vom Admin pausiert."
      : "Admin-Vorschau: Dieses Produkt wurde vom Verkäufer pausiert.";
  }
  return "Admin-Vorschau: Dieses Produkt ist nicht öffentlich sichtbar.";
}

function Detail({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div>
      <dt className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
        {icon} {label}
      </dt>
      <dd className="mt-0.5 text-sm font-semibold text-brand-ink">{value}</dd>
    </div>
  );
}
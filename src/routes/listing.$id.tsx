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
import { createFreeOrder, fetchOrderDownloads, createOrderDownloadUrl } from "@/lib/order-downloads.functions";
import { ReportButton } from "@/components/ReportButton";
import { downloadFileInBrowser } from "@/lib/browser-download";
import { recordCreatorAnalytics } from "@/lib/creator-analytics";
import { createListingSubscriptionCheckout } from "@/lib/subscriptions.functions";
import { validateBuyerPriceCents } from "@/lib/launch-rules";
import { buyerProtectionFeeCents, validateTipCents } from "@/lib/fees";
import { paymentClarity } from "@/lib/payment-clarity";
import {
  normalizeLicenseType,
  priceForLicense,
  type LicenseType,
} from "@/lib/license-pricing";
import { formatFileSize } from "@/lib/format";
import { ListingGallery } from "@/components/listing/Gallery";
import { ListingReviews } from "@/components/listing/ListingReviews";
import { SellerBox } from "@/components/listing/SellerBox";
import { RelatedRails } from "@/components/listing/RelatedRails";
import { LicenseSelector } from "@/components/listing/LicenseSelector";
import { FreeTipDialog, type TipChoice } from "@/components/listing/FreeTipDialog";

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
  const [freeBusy, setFreeBusy] = useState(false);
  const [freeDownloadSuccess, setFreeDownloadSuccess] = useState(false);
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
  const clarity = paymentClarity(l.price_model, l.billing_interval);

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

  async function handleFreeDownload() {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) {
      toast.error("Melde dich an, um kostenlos herunterzuladen.");
      navigate({ to: "/auth", search: { mode: "signin" as const } });
      return;
    }
    setFreeBusy(true);
    try {
      const { orderId } = await createFreeOrder({ data: { listingId: l.id } });
      const downloads = await fetchOrderDownloads({ data: { orderId } });
      if (downloads.length === 0) throw new Error("Für dieses Produkt wurde keine Datei hinterlegt.");
      for (const download of downloads) {
        const result = await createOrderDownloadUrl({ data: { orderId, fileId: download.id } });
        await downloadFileInBrowser(result.url, download.file_name);
      }
      setFreeDownloadSuccess(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Download konnte nicht gestartet werden.");
    } finally {
      setFreeBusy(false);
    }
  }

  function openFreeTip() {
    setTipChoice(0);
    setCustomTip("");
    setTipError(null);
    setFreeTipOpen(true);
  }

  async function continueWithTip() {
    const tipCents = tipChoice === "custom" ? parseTipInputToCents(customTip) : tipChoice;
    if (tipCents === null) {
      setTipError("Bitte einen gültigen Betrag mit höchstens zwei Nachkommastellen angeben.");
      return;
    }
    const tipValidation = validateTipCents(tipCents);
    if (tipValidation) {
      setTipError(tipValidation);
      return;
    }
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) {
      toast.error("Melde dich an, um dieses Produkt zu erhalten.");
      navigate({ to: "/auth", search: { mode: "signin" as const } });
      return;
    }
    if (tipCents === 0) {
      setFreeTipOpen(false);
      await handleFreeDownload();
      return;
    }
    addItem({
      id: l.id,
      title: l.title,
      price_cents: 0,
      cover_url: l.cover_url,
      kind: l.kind,
      price_model: "fixed",
      billing_interval: "one_time",
      license_type: "standard",
      tip_cents: tipCents,
    });
    setFreeTipOpen(false);
    toast.success("Trinkgeld hinzugefügt – schließe den Checkout ab.");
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
    if (navigator.share) {
      navigator
        .share({ title: l.title, text: l.description ?? "", url: window.location.href })
        .catch(() => {});
    } else {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Link kopiert!");
    }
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
          {typeof l.stock === "number" && (
            <Detail icon={<Package className="h-3.5 w-3.5" />} label="Verfügbar" value={`${l.stock} Stück`} />
          )}
        </dl>

        <div className="mt-8 flex items-end gap-4">
           <div className="font-display text-4xl font-extrabold text-brand">
            {l.price_model === "pwyw" ? "ab " : ""}
            {(selectedPriceCents / 100).toFixed(2)} €
            {clarity.priceSuffix}
          </div>
        </div>
        <p className="mt-1 text-xs font-semibold text-muted-foreground">{clarity.note}</p>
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
            Monatlich: Produkt {(subscriptionPriceCents / 100).toFixed(2)} € + CreaHQ Käuferschutz {(subscriptionProtectionCents / 100).toFixed(2)} € = {((subscriptionPriceCents + subscriptionProtectionCents) / 100).toFixed(2)} € gesamt.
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
          {l.kind === "digital" && fileInfo.length > 0 && (
            <div className="w-full rounded-2xl border border-border bg-surface p-3 text-xs text-muted-foreground">
              <div className="mb-1 font-bold uppercase tracking-widest text-brand">Dateiinformation</div>
              <div className="flex flex-wrap gap-2">
                {fileInfo.map((file) => (
                  <span key={file.name} className="rounded-full border border-border bg-card px-3 py-1.5 text-brand-ink">
                    {fileExtension(file.name)}{formatFileSize(file.size) ? ` · ${formatFileSize(file.size)}` : ""}
                  </span>
                ))}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              if (!l.is_public) return;
              if (l.billing_interval === "monthly") {
                void handleSubscribe();
              } else if (isFreeOffer) {
                void openFreeTip();
              } else {
                handleAddToCart(selectedPriceCents, licenseType);
              }
            }}
            disabled={!l.is_public || freeBusy || subscriptionBusy || Boolean(buyerPriceError)}
             className="min-w-[200px] flex-1 rounded-xl bg-brand px-6 py-3.5 text-base font-bold text-primary-foreground brand-glow transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {!l.is_public
              ? "Vorschau – nicht käuflich"
              : freeBusy
                ? "Wird vorbereitet …"
                : subscriptionBusy
                  ? "Abo wird vorbereitet …"
                  : l.billing_interval === "monthly"
                    ? `Jetzt abonnieren für ${((subscriptionPriceCents + subscriptionProtectionCents) / 100).toFixed(2)} € / Monat`
                    : isFreeOffer
                      ? "Kostenlos herunterladen"
                      : l.price_model === "pwyw"
                        ? `Wunschpreis · ${((buyerPriceCents || 0) / 100).toFixed(2)} € · in den Warenkorb`
                        : `In den Warenkorb · ${(selectedPriceCents / 100).toFixed(2)} €`}
          </button>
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
      </div>

      <RelatedRails
        id={l.id}
        sellerId={l.seller_id}
        category={l.category}
        sellerName={l.seller?.display_name ?? "diesem Shop"}
        sellerHandle={l.seller?.handle}
      />
      {freeDownloadSuccess && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/45 p-4" role="dialog" aria-modal="true" aria-labelledby="free-download-success-title">
          <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6 text-center shadow-2xl">
            <h2 id="free-download-success-title" className="font-display text-2xl font-black text-brand-ink">Download erfolgreich gestartet!</h2>
            <p className="mt-3 text-sm text-muted-foreground">Du findest dein Produkt auch jederzeit in deinem Dashboard unter „Meine Bestellungen“.</p>
            <button type="button" onClick={() => setFreeDownloadSuccess(false)} className="mt-5 min-h-11 rounded-full bg-brand px-6 text-sm font-bold text-primary-foreground">Schließen</button>
          </div>
        </div>
      )}
      <FreeTipDialog
        open={freeTipOpen}
        onOpenChange={setFreeTipOpen}
        freeBusy={freeBusy}
        tipChoice={tipChoice}
        onTipChoiceChange={setTipChoice}
        customTip={customTip}
        onCustomTipChange={setCustomTip}
        tipError={tipError}
        onTipErrorClear={() => setTipError(null)}
        onContinue={() => void continueWithTip()}
      />
    </div>
  );
}

function parseTipInputToCents(value: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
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
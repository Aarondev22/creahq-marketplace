import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient, queryOptions } from "@tanstack/react-query";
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
  Gavel,
  Clock,
  Timer,
  Check,
} from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  fetchListingById,
  type ListingDetail,
} from "@/lib/listings.functions";
import { startConversation } from "@/lib/chat.functions";
import { useCart } from "@/lib/cart";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { ReportButton } from "@/components/ReportButton";
import { recordCreatorAnalytics } from "@/lib/creator-analytics";
import { fetchPublicLaunchSettings } from "@/lib/platform-settings.functions";
import { validateBuyerPriceCents } from "@/lib/launch-rules";
import {
  BUYER_PROTECTION_FIXED_CENTS,
  BUYER_PROTECTION_PERCENT,
  parseTipInputCents,
  validateTipCents,
} from "@/lib/fees";
import { createAuctionCheckout, fetchListingBids, placeListingBid, type ListingBidRow } from "@/lib/auctions.functions";
import { auctionPhase, formatTimeLeft, nextMinimumBidCents, validateBidAmount } from "@/lib/auction-rules";
import { paymentClarity } from "@/lib/payment-clarity";
import {
  normalizeLicenseType,
  priceForLicense,
  type LicenseType,
} from "@/lib/license-pricing";
import { formatFileSize } from "@/lib/format";
import { stockStatus, taxNotice } from "@/lib/tax-rules";
import { formatPublishDateLocal } from "@/lib/scheduled-publish-rules";
import { ListingGallery } from "@/components/listing/Gallery";
import { ListingReviews } from "@/components/listing/ListingReviews";
import { SellerBox } from "@/components/listing/SellerBox";
import { RelatedRails } from "@/components/listing/RelatedRails";
import { LicenseSelector } from "@/components/listing/LicenseSelector";
import { FreeTipDialog, type TipChoice } from "@/components/listing/FreeTipDialog";
const ShareDialog = lazy(() => import("@/components/ShareDialog").then((m) => ({ default: m.ShareDialog })));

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
    refetchInterval: (query) => (query.state.data?.sale_type === "auction" ? 15000 : false),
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
  if (data.scheduled_preview) return <ScheduledListingPreview l={data} />;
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
  const isAuction = l.sale_type === "auction";
  const isLegacyMonthly = !isAuction && l.billing_interval === "monthly";
  const isFreeOffer = !isAuction && !isLegacyMonthly && selectedPriceCents === 0 && l.kind === "digital";
  const stock = stockStatus(l.stock);
  const soldOut = !stock.canBuy;
  const clarity = paymentClarity(l.price_model, l.billing_interval, l.sale_type);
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
          className="flex items-start gap-3 rounded-2xl border border-gold/50 bg-gold/15 px-4 py-3 text-sm text-gold-foreground lg:col-span-2"
        >
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-gold-foreground" />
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
           <span className="inline-block rounded-lg border border-border bg-card px-3 py-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
            {isDigital ? "Digital" : "Physisch"}
          </span>
          <span className="inline-block rounded-lg bg-brand px-3 py-1 text-xs font-bold uppercase tracking-wide text-primary-foreground">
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
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-gold/20 px-3 py-1 text-xs font-black text-gold-foreground">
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

        {isAuction ? (
          <div className="mt-8">
            <div className="flex flex-wrap items-end gap-3">
              <div className="font-display text-4xl font-extrabold text-brand">
                {l.auction_current_bid_cents
                  ? `${(l.auction_current_bid_cents / 100).toFixed(2)} €`
                  : `ab ${((l.auction_start_cents ?? l.price_cents) / 100).toFixed(2)} €`}
              </div>
              <span className="mb-1 rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">
                {l.auction_current_bid_cents ? "Aktuelles Höchstgebot" : "Startpreis"}
              </span>
            </div>
            <p className="mt-1 text-xs font-semibold text-muted-foreground">
              Startpreis {((l.auction_start_cents ?? l.price_cents) / 100).toFixed(2)} € · Mindestschritt {(l.auction_min_increment_cents / 100).toFixed(2)} € · Gebote sind bindend.
            </p>
          </div>
        ) : (
          <div className="mt-8 flex items-end gap-4">
            <div className="font-display text-4xl font-extrabold text-brand">
              {clarity.pricePrefix}
              {(selectedPriceCents / 100).toFixed(2)} €
              {clarity.priceSuffix}
            </div>
          </div>
        )}
        {!isAuction && clarity.note && <p className="mt-1 text-xs font-semibold text-muted-foreground">{clarity.note}</p>}
        {!isAuction && licenseType === "commercial" && l.has_commercial_license && (
          <p className="mt-1 text-xs text-muted-foreground">
            Basispreis {(l.price_cents / 100).toFixed(2)} € + gewerbliche Lizenz {(commercialSurcharge / 100).toFixed(2)} €
          </p>
        )}
        {!isAuction && l.price_model === "pwyw" && (
          <div className="mt-4 max-w-sm">
            <label htmlFor="buyer-price" className="mb-1.5 block text-sm font-bold text-brand-ink">Dein Wunschpreis</label>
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
              <span className="font-bold text-muted-foreground">€</span>
            </div>
            {buyerPriceError && <p role="alert" className="mt-1 text-xs font-semibold text-destructive">{buyerPriceError}</p>}
            <p className="mt-1 text-xs text-muted-foreground">Mindestbetrag: {(l.price_cents / 100).toFixed(2)} €. Du kannst freiwillig mehr zahlen.</p>
          </div>
        )}
        {isLegacyMonthly && (
          <p className="mt-2 rounded-2xl border border-border bg-surface px-4 py-3 text-xs font-semibold text-muted-foreground">
            Monatliche Produkt-Abos werden nicht mehr angeboten. Dieses Produkt kann nicht mehr neu abonniert werden.
          </p>
        )}
        {isDigital && (
          <p className="mt-1 text-xs font-medium text-muted-foreground">
            Endpreis (digitale Bereitstellung) · {taxNotice(l.seller?.tax_status === "business" ? "regular" : "kleinunternehmer")}
          </p>
        )}

        {l.is_public && !isAuction && !isLegacyMonthly && (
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

        {isAuction && l.is_public && <AuctionBox listing={l} />}

        <div className="mt-6 flex flex-wrap gap-2">
          {isDigital && fileInfo.length > 0 && (
            <div className="w-full rounded-2xl border border-border bg-surface p-4 text-xs">
              <div className="font-bold uppercase tracking-widest text-brand">Spezifikationen</div>
              <dl className="mt-2.5 grid gap-2 sm:grid-cols-3">
                <div>
                  <dt className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Dateiformat</dt>
                  <dd className="mt-0.5 font-semibold text-brand-ink">
                    {[...new Set(fileInfo.map((file) => file.name.split(".").pop()?.toUpperCase() || "DATEI"))].join(", ")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Dateigröße</dt>
                  <dd className="mt-0.5 font-semibold text-brand-ink">
                    {[formatTotalSize(fileInfo), `${fileInfo.length} ${fileInfo.length === 1 ? "Datei" : "Dateien"}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </dd>
                </div>
                {l.compatibility && (
                  <div>
                    <dt className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Kompatibel mit</dt>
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
                      <span className="block truncate text-xs text-muted-foreground">{file.name}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!isAuction && (launchNoticeEnabled ? (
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
                if (!l.is_public || isLegacyMonthly) return;
                if (isFreeOffer) {
                  openFreeTip();
                } else {
                  handleAddToCart(selectedPriceCents, licenseType);
                }
              }}
              disabled={!l.is_public || Boolean(buyerPriceError) || soldOut || isLegacyMonthly}
               className="min-w-[200px] flex-1 rounded-xl bg-brand px-6 py-3.5 text-base font-bold text-primary-foreground brand-glow transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {!l.is_public
                ? "Vorschau – nicht käuflich"
                : isLegacyMonthly
                  ? "Monatliche Abos nicht mehr verfügbar"
                  : soldOut
                    ? "Ausverkauft"
                    : isFreeOffer
                      ? "In den Warenkorb · Kostenlos"
                      : l.price_model === "pwyw"
                          ? `Wunschpreis · ${((buyerPriceCents || 0) / 100).toFixed(2)} € · in den Warenkorb`
                          : `In den Warenkorb · ${(selectedPriceCents / 100).toFixed(2)} €`}
            </button>
          ))}
          <button
            type="button"
            onClick={handleFavorite}
            aria-label="Favorisieren"
            title={isFav ? "Aus Favoriten entfernen" : "Favorisieren"}
            className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-border bg-card text-brand-ink transition-colors hover:border-brand hover:text-brand"
          >
            <Heart className={`h-5 w-5 ${isFav ? "fill-destructive text-destructive" : ""}`} />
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
            <p className="mt-1 text-xs text-muted-foreground">Der Käuferschutz ({String(BUYER_PROTECTION_PERCENT).replace(".", ",")} % + {(BUYER_PROTECTION_FIXED_CENTS / 100).toFixed(2).replace(".", ",")} €) fällt nur bei Produktkäufen und Auktionen an – nicht bei Gratis-Downloads, Trinkgeld, Pro-Abo oder Speicher-Add-on.</p>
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
      <Suspense fallback={null}>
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
      </Suspense>
    </div>
  );
}

function AuctionBox({ listing }: { listing: ListingDetail }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const startCents = listing.auction_start_cents ?? listing.price_cents;
  const incrementCents = listing.auction_min_increment_cents;
  const minimumBid = nextMinimumBidCents({
    startCents,
    currentBidCents: listing.auction_current_bid_cents,
    incrementCents,
  });
  const phase = auctionPhase(listing.auction_ends_at, new Date());
  const [now, setNow] = useState(() => new Date());
  const [bidValue, setBidValue] = useState((minimumBid / 100).toFixed(2));
  const [bidBusy, setBidBusy] = useState(false);
  const [waiverAccepted, setWaiverAccepted] = useState(false);
  const [payBusy, setPayBusy] = useState(false);

  useEffect(() => {
    if (phase !== "live") return;
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    setNow(new Date());
  }, [listing.auction_current_bid_cents, listing.auction_ends_at]);

  useEffect(() => {
    setBidValue((minimumBid / 100).toFixed(2));
  }, [minimumBid]);

  const livePhase = auctionPhase(listing.auction_ends_at, now);
  const isSeller = Boolean(user && user.id === listing.seller_id);
  const isWinner = Boolean(
    phase === "ended" &&
    user &&
    listing.auction_current_bidder_id === user.id &&
    !listing.auction_sold_at,
  );

  const bidsQuery = useQuery({
    queryKey: ["listing-bids", listing.id],
    queryFn: () => fetchListingBids({ data: { listingId: listing.id } }),
    refetchInterval: 15000,
    retry: false,
  });
  const bids: ListingBidRow[] = bidsQuery.data ?? [];

  async function submitBid() {
    if (!user) {
      toast.error("Bitte melde dich an, um zu bieten.");
      return;
    }
    const raw = parseFloat(bidValue.replace(",", "."));
    const amountCents = Number.isFinite(raw) ? Math.round(raw * 100) : 0;
    const error = validateBidAmount({
      amountCents,
      startCents,
      currentBidCents: listing.auction_current_bid_cents,
      incrementCents,
      endsAt: listing.auction_ends_at ?? new Date(0),
      now,
      isSeller,
    });
    if (error) {
      toast.error(error);
      return;
    }
    setBidBusy(true);
    try {
      await placeListingBid({ data: { listingId: listing.id, amountCents } });
      toast.success("Dein Gebot ist eingegangen.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["listing", listing.id] }),
        queryClient.invalidateQueries({ queryKey: ["listing-bids", listing.id] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Das Gebot konnte nicht gespeichert werden.");
    } finally {
      setBidBusy(false);
    }
  }

  async function startWinnerCheckout() {
    if (!waiverAccepted) {
      toast.error("Bitte bestätige den Hinweis zum Widerrufsrecht.");
      return;
    }
    setPayBusy(true);
    try {
      const result = await createAuctionCheckout({ data: { listingId: listing.id, waiverAccepted } });
      window.location.assign(result.url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Der Bezahlvorgang konnte nicht gestartet werden.");
      setPayBusy(false);
    }
  }

  return (
    <section className="mt-6 rounded-3xl border border-brand/20 bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Gavel className="h-5 w-5 text-brand" />
          <h2 className="font-display text-xl font-black text-brand-ink">Auktion</h2>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${livePhase === "live" ? "bg-brand-soft text-brand" : "bg-surface text-muted-foreground"}`}>
          {livePhase === "live" ? <Timer className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
          {livePhase === "live" ? `Endet in ${formatTimeLeft(listing.auction_ends_at, now)}` : "Auktion beendet"}
        </span>
      </div>

      {listing.auction_sold_at ? (
        <p className="mt-4 rounded-2xl bg-surface px-4 py-3 text-sm font-semibold text-brand-ink">
          Diese Auktion wurde für {((listing.auction_current_bid_cents ?? 0) / 100).toFixed(2)} € bezahlt.
        </p>
      ) : isWinner ? (
        <div className="mt-4 rounded-2xl border border-brand/30 bg-brand-soft/50 p-4">
          <p className="text-sm font-bold text-brand-ink">
            Glückwunsch! Du hast die Auktion mit {((listing.auction_current_bid_cents ?? 0) / 100).toFixed(2)} € gewonnen.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Bezahle jetzt dein Höchstgebot. Danach steht dir der Download bereit.
          </p>
          <label className="mt-3 flex items-start gap-2 text-xs font-semibold text-brand-ink">
            <input
              type="checkbox"
              checked={waiverAccepted}
              onChange={(event) => setWaiverAccepted(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border"
            />
            <span>Ich verlange die sofortige Bereitstellung des digitalen Inhalts und bestätige, dass mein Widerrufsrecht mit Beginn des Downloads erlischt.</span>
          </label>
          <button
            type="button"
            onClick={() => void startWinnerCheckout()}
            disabled={payBusy || !waiverAccepted}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-bold text-primary-foreground brand-glow disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Check className="h-4 w-4" /> {payBusy ? "Bezahlung wird vorbereitet …" : `Jetzt bezahlen · ${((listing.auction_current_bid_cents ?? 0) / 100).toFixed(2)} €`}
          </button>
        </div>
      ) : livePhase === "live" ? (
        <div className="mt-4">
          <p className="text-xs font-semibold text-muted-foreground">
            {listing.auction_current_bid_cents
              ? `Aktuelles Höchstgebot: ${(listing.auction_current_bid_cents / 100).toFixed(2)} €`
              : `Startpreis: ${(startCents / 100).toFixed(2)} €`}
            {" · "}Mindestschritt: {(incrementCents / 100).toFixed(2)} €
          </p>
          {isSeller ? (
            <p className="mt-3 rounded-2xl bg-surface px-4 py-3 text-sm font-semibold text-brand-ink">
              Du bist der Verkäufer. Du kannst bei deiner eigenen Auktion nicht bieten.
            </p>
          ) : !user ? (
            <p className="mt-3 rounded-2xl bg-surface px-4 py-3 text-sm text-brand-ink">
              <Link to="/auth" search={{ mode: "signin" as const }} className="font-bold text-brand underline">Melde dich an</Link>, um zu bieten.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <div className="min-w-[160px] flex-1">
                <label htmlFor="auction-bid" className="mb-1 block text-xs font-bold text-brand-ink">
                  Dein Gebot in € (mindestens {(minimumBid / 100).toFixed(2)} €)
                </label>
                <input
                  id="auction-bid"
                  type="number"
                  min={(minimumBid / 100).toFixed(2)}
                  step={(incrementCents / 100).toFixed(2)}
                  value={bidValue}
                  onChange={(event) => setBidValue(event.target.value)}
                  className="min-h-11 w-full rounded-xl border border-border bg-background px-4 text-base font-bold focus:border-brand focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => void submitBid()}
                disabled={bidBusy}
                className="min-h-11 rounded-xl bg-brand px-5 text-sm font-bold text-primary-foreground brand-glow disabled:cursor-not-allowed disabled:opacity-60"
              >
                {bidBusy ? "Gebot wird geprüft …" : "Gebot abgeben"}
              </button>
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            Gebote sind bindend. Gebote in den letzten 2 Minuten verlängern die Auktion um 2 Minuten.
          </p>
        </div>
      ) : (
        <p className="mt-4 rounded-2xl bg-surface px-4 py-3 text-sm font-semibold text-brand-ink">
          {listing.auction_current_bid_cents
            ? "Die Auktion ist beendet. Der Höchstbieter kann jetzt bezahlen."
            : "Die Auktion ist ohne Gebot beendet."}
        </p>
      )}

      <div className="mt-5 border-t border-border pt-4">
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Gebotsverlauf</h3>
        {bidsQuery.isLoading ? (
          <p className="mt-2 text-xs text-muted-foreground">Gebote werden geladen …</p>
        ) : bids.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">Noch keine Gebote.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {bids.map((bid) => (
              <li key={bid.id} className="flex items-center justify-between gap-3 rounded-xl bg-surface px-3 py-2 text-xs">
                <span className="font-semibold text-brand-ink">{bid.bidder_name}</span>
                <span className="font-bold text-brand">{(bid.amount_cents / 100).toFixed(2)} €</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function formatTotalSize(files: { size?: number }[]): string {
  const total = files.reduce((sum, file) => sum + (file.size ?? 0), 0);
  return total > 0 ? formatFileSize(total) : "";
}

function ScheduledListingPreview({ l }: { l: ListingDetail }) {
  const navigate = useNavigate();
  const [presaved, setPresaved] = useState(false);
  const [presaveId, setPresaveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cover = l.cover_url ?? (l.images ?? []).find(Boolean) ?? null;
  const shopName = l.seller?.display_name?.trim() || (l.seller?.handle ? `@${l.seller.handle}` : "CreaHQ Shop");

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data } = await supabase
        .from("listing_presaves")
        .select("id")
        .eq("user_id", u.user.id)
        .eq("listing_id", l.id)
        .maybeSingle();
      if (!active) return;
      setPresaveId(data?.id ?? null);
      setPresaved(Boolean(data));
    })();
    return () => {
      active = false;
    };
  }, [l.id]);

  async function togglePresave() {
    if (busy) return;
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) {
      toast.error("Melde dich an, um dir das Produkt zu merken.");
      navigate({ to: "/auth", search: { mode: "signin" as const } });
      return;
    }
    setBusy(true);
    try {
      if (presaved && presaveId) {
        const { error } = await supabase.from("listing_presaves").delete().eq("id", presaveId);
        if (error) return toast.error(error.message);
        setPresaved(false);
        setPresaveId(null);
        toast.success("Nicht mehr gemerkt");
      } else {
        const { data, error } = await supabase
          .from("listing_presaves")
          .insert({ user_id: u.user.id, listing_id: l.id })
          .select("id")
          .single();
        if (error) return toast.error(error.message);
        setPresaved(true);
        setPresaveId(data.id);
        toast.success("Gemerkt! Du wirst zum Start benachrichtigt.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-shell py-9 sm:py-12">
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="overflow-hidden rounded-3xl border border-border bg-card">
          {cover ? (
            <img src={cover} alt={l.title} className="aspect-[4/3] w-full object-cover" />
          ) : (
            <div className="aspect-[4/3] w-full bg-gradient-to-br from-brand-soft via-card to-surface-warm" />
          )}
        </div>
        <div className="flex flex-col justify-center">
          <span className="inline-flex w-fit items-center rounded-lg bg-brand px-3 py-1 text-xs font-bold uppercase tracking-wide text-primary-foreground">
            Geplantes Produkt
          </span>
          {l.category && (
            <span className="mt-3 inline-flex w-fit rounded-lg bg-brand-soft px-3 py-1 text-xs font-bold uppercase tracking-wide text-brand">
              {l.category}
            </span>
          )}
          <h1 className="mt-3 font-display text-4xl font-extrabold text-brand-ink">{l.title}</h1>
          <p className="mt-3 text-sm font-semibold text-muted-foreground">von {shopName}</p>
          <p className="mt-5 inline-flex items-center gap-2 font-display text-lg font-bold text-brand-ink">
            <Clock className="h-5 w-5 text-brand" />
            {l.publish_at ? formatPublishDateLocal(l.publish_at) : "Erscheint in Kürze"}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Kauf, Gebote und Downloads sind erst ab dem Startzeitpunkt verfügbar.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void togglePresave()}
            className={`mt-6 inline-flex min-h-11 w-fit items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${presaved ? "border-brand bg-brand text-primary-foreground" : "border-brand/40 bg-brand-soft text-brand-ink hover:border-brand"}`}
          >
            <Heart className={`h-4 w-4 ${presaved ? "fill-current" : ""}`} />
            {presaved ? "Gemerkt" : "Merken"}
          </button>
        </div>
      </div>
    </div>
  );
}

function previewNotice(l: ListingDetail): string {
  if (l.preview_state === "gesperrt" || l.moderation_status === "rejected" || l.status === "suspended") {
    return "Admin-Vorschau: Dieses Produkt wurde vom Admin gesperrt.";
  }
  if (l.preview_state === "in_pruefung" || l.moderation_status === "pending") {
    return "Admin-Vorschau: Dieses Produkt wird noch geprüft und ist für normale Besucher nicht sichtbar.";
  }
  if (l.pause_reason === "admin_paused" && l.paused_until && new Date(l.paused_until) > new Date()) {
    return "Admin-Vorschau: Dieses Produkt wurde vom Admin pausiert.";
  }
  if (l.status === "paused" || l.status === "draft") {
    return "Admin-Vorschau: Dieses Produkt wurde vom Verkäufer pausiert.";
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
      <dt className="flex items-center gap-1 text-xs font-bold uppercase tracking-widest text-muted-foreground">
        {icon} {label}
      </dt>
      <dd className="mt-0.5 text-sm font-semibold text-brand-ink">{value}</dd>
    </div>
  );
}
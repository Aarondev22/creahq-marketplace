import { createFileRoute, notFound, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery, useQuery, queryOptions } from "@tanstack/react-query";
import { motion } from "motion/react";
import {
  ArrowLeft,
  Heart,
  Share2,
  Shield,
  Truck,
  Download,
  MessageCircle,
  Star,
  Package,
  BadgeCheck,
  Crown,
} from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  fetchListingById,
  fetchRelatedListings,
  type ListingCard,
  type ListingDetail,
} from "@/lib/listings.functions";
import { startConversation } from "@/lib/chat.functions";
import { useCart } from "@/lib/cart";
import { toast } from "sonner";
import { fetchListingReviews, summarize } from "@/lib/reviews";
import { parseTheme, parseBadges } from "@/lib/shopTheme";
import { ShopBadges, accentStyle } from "@/components/ShopFx";
import { createFreeOrder, fetchOrderDownloads, createOrderDownloadUrl } from "@/lib/order-downloads.functions";
import { ReportButton } from "@/components/ReportButton";
import { downloadFileInBrowser } from "@/lib/browser-download";
import { recordCreatorAnalytics } from "@/lib/creator-analytics";
import { SellerLegalNotice } from "@/components/SellerLegalNotice";
import { createListingSubscriptionCheckout } from "@/lib/subscriptions.functions";
import { validateBuyerPriceCents } from "@/lib/launch-rules";
import { buyerProtectionFeeCents } from "@/lib/fees";
import { paymentClarity } from "@/lib/payment-clarity";

const listingQuery = (id: string) =>
  queryOptions({
    queryKey: ["listing", id],
    queryFn: () => fetchListingById({ data: { id } }),
  });

export const Route = createFileRoute("/listing/$id")({
  loader: async ({ params, context }) => {
    const listing = await context.queryClient.ensureQueryData(listingQuery(params.id));
    if (!listing) throw notFound();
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
  const { data } = useSuspenseQuery(listingQuery(id));
  if (!data) throw notFound();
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
  const buyerPriceCents = Math.round(Number(buyerPrice.replace(",", ".")) * 100);
  const buyerPriceError = l.price_model === "pwyw"
    ? validateBuyerPriceCents(l.price_cents, buyerPriceCents)
    : null;
  const subscriptionPriceCents = l.price_model === "pwyw" ? buyerPriceCents : l.price_cents;
  const subscriptionProtectionCents = l.billing_interval === "monthly"
    ? buyerProtectionFeeCents(subscriptionPriceCents)
    : 0;
  const clarity = paymentClarity(l.price_model, l.billing_interval);

  useEffect(() => {
    setBuyerPrice((l.price_cents / 100).toFixed(2));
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

  function handleAddToCart(priceCents = l.price_cents) {
    void recordCreatorAnalytics("cart_add", l.id).catch((error: unknown) => {
      console.warn("Warenkorb-Aktion konnte nicht erfasst werden.", error);
    });
    addItem({
      id: l.id,
      title: l.title,
      price_cents: priceCents,
      cover_url: l.cover_url,
      kind: l.kind,
      price_model: l.price_model,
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

  function formatFileSize(bytes?: number) {
    if (!bytes || bytes <= 0) return "";
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
    return `${Math.max(1, Math.round(bytes / 1024 / 1024))} MB`;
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
      <span className="paint-splash -right-24 top-16 rotate-[20deg] bg-paint-sun/15" aria-hidden="true" />
      <div className="space-y-3">
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="aspect-square overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-brand-soft via-card to-surface-warm shadow-[0_20px_50px_-38px_color-mix(in_oklab,var(--brand-ink)_55%,transparent)]"
        >
          {allImages[activeImg] && <img src={allImages[activeImg]} alt={l.title} className="h-full w-full object-cover" />}
        </motion.div>
        {allImages.length > 1 && (
          <div className="grid grid-cols-4 gap-2">
            {allImages.map((src, i) => (
              <button
                key={`${src}-${i}`}
                type="button"
                onClick={() => setActiveImg(i)}
                aria-label={`Bild ${i + 1} anzeigen`}
                 className={`aspect-square overflow-hidden rounded-lg border-2 transition-colors ${
                  i === activeImg ? "border-brand" : "border-border hover:border-brand/50"
                }`}
              >
                <img src={src} alt={`${l.title} — Bild ${i + 1}`} className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>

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
            {(l.price_cents / 100).toFixed(2)} €
            {clarity.priceSuffix}
          </div>
        </div>
        <p className="mt-1 text-xs font-semibold text-muted-foreground">{clarity.note}</p>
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
              if (l.billing_interval === "monthly") {
                void handleSubscribe();
              } else if (l.price_model === "fixed" && l.price_cents === 0 && l.kind === "digital") {
                void handleFreeDownload();
              } else {
                handleAddToCart(l.price_model === "pwyw" ? buyerPriceCents : l.price_cents);
              }
            }}
            disabled={freeBusy || subscriptionBusy || Boolean(buyerPriceError)}
             className="min-w-[200px] flex-1 rounded-xl bg-brand px-6 py-3.5 text-base font-bold text-primary-foreground brand-glow transition-transform hover:-translate-y-0.5"
          >
            {freeBusy
              ? "Wird vorbereitet …"
              : subscriptionBusy
                ? "Abo wird vorbereitet …"
                : l.billing_interval === "monthly"
                  ? `Jetzt abonnieren für ${((subscriptionPriceCents + subscriptionProtectionCents) / 100).toFixed(2)} € / Monat`
                  : l.price_model === "fixed" && l.price_cents === 0 && l.kind === "digital"
                ? "Kostenlos herunterladen"
                : l.price_model === "pwyw"
                  ? `Wunschpreis · ${((buyerPriceCents || 0) / 100).toFixed(2)} € · in den Warenkorb`
                  : "In den Warenkorb"}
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
            <p className="mt-3 text-sm text-muted-foreground">Du findest dein Produkt auch jederzeit in deinem Dashboard unter „Meine Käufe &amp; Downloads“.</p>
            <button type="button" onClick={() => setFreeDownloadSuccess(false)} className="mt-5 min-h-11 rounded-full bg-brand px-6 text-sm font-bold text-primary-foreground">Schließen</button>
          </div>
        </div>
      )}
    </div>
  );
}

function ListingReviews({ listingId }: { listingId: string }) {
  const { data: reviews = [] } = useQuery({
    queryKey: ["reviews", listingId],
    queryFn: () => fetchListingReviews(listingId),
  });
  const sum = summarize(reviews);
  return (
    <div className="mt-2">
      <div className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
        <Star className="h-3 w-3 fill-current" />
        {sum.count ? `${sum.avg.toFixed(1).replace(".", ",")} · ${sum.count} Bewertung${sum.count === 1 ? "" : "en"}` : "noch keine Bewertungen"}
      </div>
      {reviews.length > 0 && (
        <ul className="mt-3 grid gap-2">
          {reviews.slice(0, 3).map((r) => (
            <li key={r.id} className="rounded-2xl bg-surface px-4 py-2.5 text-sm">
              <div className="flex items-center text-amber-500" aria-label={`${r.rating} von 5 Sternen`}>
                {Array.from({ length: 5 }, (_, i) => <Star key={i} className={`h-3.5 w-3.5 ${i < r.rating ? "fill-current" : "text-muted-foreground/40"}`} />)}
              </div>
              {r.body && <p className="mt-1 text-foreground/80">{r.body}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SellerBox({ seller }: { seller: NonNullable<ListingDetailSeller> }) {
  const theme = parseTheme(seller.shop_theme, seller.is_pro);
  const badges = parseBadges(seller.shop_badges, seller.is_pro);
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 22 }}
      className="mt-3 rounded-2xl border bg-card p-3"
      style={{ ...accentStyle(theme), borderColor: `color-mix(in oklab, ${theme.accent} 40%, transparent)`, background: `linear-gradient(135deg, color-mix(in oklab, ${theme.accent} 10%, var(--card)), var(--card))` }}
    >
      <Link
        to="/shop/$handle"
        params={{ handle: seller.handle ?? "" }}
        className="flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-ink hover:text-brand"
      >
        <span
          className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full text-xs font-bold text-primary-foreground"
          style={{ background: theme.accent }}
        >
          {seller.avatar_url ? <img src={seller.avatar_url} alt="" className="h-full w-full object-cover" /> : (seller.display_name ?? "?").slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0">
          <span className="block truncate">Shop: {seller.display_name}</span>
          {seller.is_verified && <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand"><BadgeCheck className="h-3.5 w-3.5" /> Geprüfter Creator</span>}
          {seller.is_pro && <span className="inline-flex items-center gap-1 text-xs font-semibold text-gold-foreground"><Crown className="h-3.5 w-3.5" /> Pro</span>}
          {seller.handle ? <span className="block text-xs font-medium text-muted-foreground">@{seller.handle}</span> : null}
        </span>
      </Link>
      {badges.length > 0 && (
        <div className="mt-2">
          <ShopBadges badges={badges} accent={theme.accent} size="sm" />
        </div>
      )}
      <div className="mt-1">
        <SellerLegalNotice imprint={seller.shop_imprint} />
      </div>
    </motion.div>
  );
}

type ListingDetailSeller = ListingDetail["seller"];

function RelatedRails({
  id,
  sellerId,
  category,
  sellerName,
  sellerHandle,
}: {
  id: string;
  sellerId: string;
  category: string | null;
  sellerName: string;
  sellerHandle?: string | null;
}) {
  const [similarVisible, setSimilarVisible] = useState(4);
  useEffect(() => setSimilarVisible(4), [id]);
  const { data } = useQuery({
    queryKey: ["related", id],
    queryFn: () => fetchRelatedListings({ data: { id, sellerId, category } }),
  });

  return (
    <div className="space-y-12 pt-4 lg:col-span-2">
      <Rail
        title={`Sachen vom Shop · ${sellerName}`}
        subtitle="Weitere Produkte von diesem Creator."
        items={data?.fromShop.slice(0, 4) ?? []}
        empty={`${sellerName} hat aktuell keine weiteren Produkte online.`}
        viewAll={
          sellerHandle || (data?.fromShop.length ?? 0) > 4
            ? {
                to: "/shop/$handle" as const,
                params: { handle: sellerHandle ?? sellerId },
                label: "Alle Produkte des Shops ansehen",
              }
            : null
        }
      />
      <Rail
        title="Ähnliche Produkte"
        subtitle="Passt vielleicht auch — kuratiert aus CreaHQ."
        items={data?.similar.slice(0, similarVisible) ?? []}
        empty="Noch nichts Ähnliches auf CreaHQ. Schau später nochmal rein."
        viewAll={{ to: "/browse" as const, params: undefined, label: "Alle ähnlichen Produkte ansehen →" }}
        canLoadMore={(data?.similar.length ?? 0) > similarVisible}
        onLoadMore={() => setSimilarVisible((count) => count + 4)}
      />
    </div>
  );
}

function Rail({
  title,
  subtitle,
  items,
  empty,
  viewAll,
  canLoadMore = false,
  onLoadMore,
}: {
  title: string;
  subtitle: string;
  items: ListingCard[];
  empty: string;
  viewAll:
    | { to: "/browse"; params: undefined; label: string }
    | { to: "/shop/$handle"; params: { handle: string }; label: string }
    | null;
  canLoadMore?: boolean;
  onLoadMore?: () => void;
}) {
  return (
    <section>
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-black text-brand-ink">{title}</h2>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {viewAll && (
          viewAll.to === "/browse" ? (
            <Link to="/browse" search={{ q: "", kind: "" as const, cat: "", min: "", max: "", sort: "new" as const }} className="text-xs font-semibold text-brand hover:underline">
              {viewAll.label}
            </Link>
          ) : (
            <Link
              to="/shop/$handle"
              params={viewAll.params}
              className="inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-xs font-bold text-primary-foreground hover:opacity-90"
            >
              {viewAll.label}
            </Link>
          )
        )}
      </div>
      {items.length === 0 ? (
         <div className="rounded-2xl border-2 border-dashed border-brand/25 bg-card/55 p-8 text-center text-sm text-muted-foreground">
          {empty}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((item) => (
            <Link
              key={item.id}
              to="/listing/$id"
              params={{ id: item.id }}
               className="group overflow-hidden rounded-2xl border border-border/80 bg-card/95 transition-all hover:-translate-y-1 hover:border-brand/50 hover:shadow-lg"
            >
              <div className="flex aspect-square items-center justify-center bg-gradient-to-br from-brand-soft/60 via-transparent to-amber-100/40 text-4xl">
                {item.cover_url && (
                  <img src={item.cover_url} alt={item.title} className="h-full w-full object-cover" />
                )}
              </div>
              <div className="p-3">
                <div className="text-xs font-bold uppercase tracking-widest text-brand/70">
                  {item.category ?? (item.kind === "digital" ? "Digital" : "Physisch")}
                </div>
                <div className="mt-0.5 truncate text-sm font-semibold text-brand-ink group-hover:text-brand">
                  {item.title}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {(item.price_cents / 100).toFixed(2)} €
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
      {canLoadMore && onLoadMore && (
        <button type="button" onClick={onLoadMore} className="mt-4 min-h-11 rounded-full border border-brand px-5 text-sm font-bold text-brand hover:bg-brand-soft">
          Mehr ähnliche Produkte laden
        </button>
      )}
    </section>
  );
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
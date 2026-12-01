import { CopyrightReportButton } from "@/components/CopyrightReportButton";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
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

const listingQuery = (id: string) =>
  queryOptions({
    queryKey: ["listing", id],
    queryFn: () => fetchListingById({ data: { id } }),
  });

function isPlaceholder(id: string) {
  return id.startsWith("beispiel");
}

export const Route = createFileRoute("/listing/$id")({
  loader: async ({ params, context }) => {
    if (isPlaceholder(params.id)) return;
    await context.queryClient.ensureQueryData(listingQuery(params.id));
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
    <div className="p-10 text-center text-sm text-muted-foreground">Listing nicht gefunden.</div>
  ),
});

function ListingPage() {
  const { id } = Route.useParams();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);
  if (isPlaceholder(id)) return <PlaceholderListing id={id} />;
  return <RealListing id={id} />;
}

function RealListing({ id }: { id: string }) {
  const { data } = useSuspenseQuery(listingQuery(id));
  if (!data) return <PlaceholderListing id={id} />;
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
  const [fileInfo, setFileInfo] = useState<{ name: string; size?: number }[]>([]);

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
    Promise.all([
      supabase
        .from("listing_files")
        .select("file_name,file_path")
        .eq("listing_id", l.id),
      supabase.storage.from("listing-files").list(`${l.seller_id}/${l.id}`),
    ])
      .then(([filesResult, storageResult]) => {
        if (!active) return;
        const storageFiles = storageResult.data ?? [];
        setFileInfo(
          (filesResult.data ?? []).map((file) => {
            const name = file.file_name;
            const storageName = file.file_path.split("/").pop();
            const match = storageFiles.find((item) => item.name === storageName);
            return { name, size: match?.metadata?.size };
          }),
        );
      });
    return () => { active = false; };
  }, [l.id]);

  function handleAddToCart() {
    addItem({
      id: l.id,
      title: l.title,
      price_cents: l.price_cents,
      cover_url: l.cover_url,
      kind: l.kind,
    });
    toast.success("In den Warenkorb gelegt!");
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
        window.open(result.url, "_blank", "noopener,noreferrer");
      }
      toast.success("Kostenloser Download gestartet.");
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
      const sellerId = l.seller_id ?? l.seller?.id;
      if (!sellerId) throw new Error("Keine Verkäufer-ID gefunden");
      const convId = await startConversation(l.id, sellerId);
      navigate({ to: "/chat/$id", params: { id: convId }, search: { offer: withOffer ? 1 : undefined } });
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
    <div className="relative mx-auto grid max-w-6xl gap-8 px-4 py-9 sm:px-6 sm:py-12 lg:grid-cols-2">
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
        </div>

         <h1 className="mt-2 font-display text-4xl font-extrabold text-brand-ink">{l.title}</h1>
        {l.seller && <SellerBox seller={l.seller} />}

        <ListingReviews listingId={l.id} />
        <div className="mt-3"><CopyrightReportButton listingId={l.id} /></div>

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
            {(l.price_cents / 100).toFixed(2)} €
          </div>
        </div>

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
            onClick={l.price_cents === 0 && l.kind === "digital" ? handleFreeDownload : handleAddToCart}
            disabled={freeBusy}
             className="min-w-[200px] flex-1 rounded-xl bg-brand px-6 py-3.5 text-base font-bold text-primary-foreground brand-glow transition-transform hover:-translate-y-0.5"
          >
            {freeBusy
              ? "Wird vorbereitet …"
              : l.price_cents === 0 && l.kind === "digital"
                ? "Kostenlos herunterladen"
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
                label: "Alle Produkte des Shops ansehen →",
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

function PlaceholderListing({ id }: { id: string }) {
  const nr = id.split("-").pop() ?? "01";
  const [fav, setFav] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  const isVerpackung = id.startsWith("beispiel-verpackung-");
  const kind = id.includes("-verpackung-") ? "Verpackung" : "Digital · Physisch";
  const shopHandle = isVerpackung ? "packshop" : "creator";
  const shopName = isVerpackung ? "PackShop" : "Creator-Shop";
  const productTitle = isVerpackung
    ? "Verpackungs-Bundle · Platzhalter"
    : "Hier wohnt ein echtes Produkt.";

  return (
     <div className="relative mx-auto max-w-6xl px-5 py-9 sm:px-6">
       <span className="paint-splash -right-24 top-10 rotate-[20deg] bg-paint-sun/15" aria-hidden="true" />
      <Link
        to="/"
        className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-3 py-1.5 text-xs font-bold text-brand-ink hover:bg-brand hover:text-primary-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Zurück zur Startseite
      </Link>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Link
          to="/shop/$handle"
          params={{ handle: shopHandle }}
          className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 font-semibold text-brand-ink hover:border-brand hover:bg-brand-soft hover:text-brand"
        >
          <span className="grid h-5 w-5 place-items-center rounded-full bg-brand/15 text-[10px] font-bold text-brand">
            {shopName.slice(0, 1)}
          </span>
          Shop: {shopName}
        </Link>
        <span>›</span>
        <span className="font-semibold text-brand-ink">{productTitle}</span>
        <span className="ml-auto rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-brand">
          Platzhalter
        </span>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <div className="space-y-3">
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            className="relative flex aspect-square items-center justify-center overflow-hidden rounded-[2rem] border-2 border-dashed border-brand/30 bg-gradient-to-br from-brand-soft/60 via-transparent to-amber-100/40"
          >
            <div className="text-center">
              <p className="mt-4 text-xs font-bold uppercase tracking-widest text-brand/70">
                Platzhalter #{String(nr).padStart(2, "0")}
              </p>
            </div>
          </motion.div>
          <div className="grid grid-cols-4 gap-2">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="aspect-square rounded-xl border border-dashed border-brand/20 bg-brand-soft/40"
              />
            ))}
          </div>
        </div>

        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-block rounded-full bg-brand-soft px-3 py-1 text-xs font-bold uppercase tracking-widest text-brand">
              Beispiel-Kategorie
            </span>
            <span className="inline-block rounded-full border border-border bg-card px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
              {kind}
            </span>
          </div>

          <h1 className="mt-2 font-display text-4xl font-black text-brand-ink">{productTitle}</h1>

          <div className="mt-3">
            <Link
              to="/shop/$handle"
              params={{ handle: shopHandle }}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-sm font-semibold text-brand-ink hover:border-brand hover:bg-brand-soft hover:text-brand"
            >
              <span className="grid h-7 w-7 place-items-center rounded-full bg-brand/15 text-xs font-bold text-brand">
                {shopName.slice(0, 1)}
              </span>
              Shop: {shopName}
            </Link>
          </div>

          <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
            <Star className="h-3 w-3 fill-current" /> 0,0 · noch keine Bewertungen
          </div>

          <div className="mt-6 space-y-2">
            <div className="h-3 w-11/12 rounded-full bg-brand/15" />
            <div className="h-3 w-9/12 rounded-full bg-brand/10" />
            <div className="h-3 w-10/12 rounded-full bg-brand/15" />
            <div className="h-3 w-6/12 rounded-full bg-brand/10" />
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-3 rounded-2xl border border-border bg-card p-4 text-sm">
            <Detail icon={<Download className="h-3.5 w-3.5" />} label="Typ" value={kind} />
            <Detail
              icon={<Truck className="h-3.5 w-3.5" />}
              label="Lieferzeit"
              value={isVerpackung ? "2–4 Werktage" : "Sofort verfügbar"}
            />
            <Detail icon={<Shield className="h-3.5 w-3.5" />} label="Käuferschutz" value="Über CreaHQ" />
            <Detail icon={<MessageCircle className="h-3.5 w-3.5" />} label="Support" value="Direkt vom Creator" />
          </dl>

          <div className="mt-8 flex items-end gap-4">
            <div className="font-display text-4xl font-black text-brand">—,— €</div>
            <span className="pb-2 text-xs text-muted-foreground">
              Preis, sobald ein Creator auf „Veröffentlichen“ drückt.
            </span>
          </div>

          <div className="mt-6 flex gap-2">
            <button
              type="button"
              disabled
              className="flex-1 cursor-not-allowed rounded-full bg-brand/60 px-6 py-4 text-base font-bold text-primary-foreground brand-glow"
            >
              In den Warenkorb
            </button>
            <button
              type="button"
              onClick={() => setFav((v) => !v)}
              aria-pressed={fav}
              aria-label="Favorisieren"
              className={`grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 transition-colors ${
                fav
                  ? "border-red-500 bg-red-50 text-red-500"
                  : "border-border bg-card text-brand-ink hover:border-brand hover:text-brand"
              }`}
            >
              <Heart className={`h-5 w-5 ${fav ? "fill-current" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              aria-label="Chat mit Verkäufer"
              className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-border bg-card text-brand-ink transition-colors hover:border-brand hover:text-brand"
            >
              <MessageCircle className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Teilen"
              className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-border bg-card text-brand-ink transition-colors hover:border-brand hover:text-brand"
            >
              <Share2 className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-6 rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
            Das ist ein <strong className="text-brand-ink">Platzhalter-Produkt</strong> — Struktur
            einer echten Produktseite.
          </div>
        </div>
      </div>

      {chatOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
          onClick={() => setChatOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl"
          >
            <h3 className="font-display text-xl font-black text-brand-ink">Chat mit {shopName}</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Sobald der Shop live ist, schreibst du hier direkt mit dem Creator.
            </p>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              className="mt-4 w-full rounded-full bg-brand px-4 py-2 text-sm font-bold text-primary-foreground"
            >
              Schließen
            </button>
          </div>
        </div>
      )}
    </div>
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
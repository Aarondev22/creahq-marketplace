import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState } from "react";
import {
  Clock,
  Heart,
  MessageCircle,
  RefreshCw,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Package,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchListingById } from "@/lib/listings.functions";
import { fetchServiceOffer, type ServicePackage } from "@/lib/services.functions";
import { useCart } from "@/lib/cart";
import { ReportButton } from "@/components/ReportButton";
import { recordCreatorAnalytics } from "@/lib/creator-analytics";
import { ListingGallery } from "@/components/listing/Gallery";
import { ListingReviews } from "@/components/listing/ListingReviews";
import { SellerBox } from "@/components/listing/SellerBox";
import { RelatedRails } from "@/components/listing/RelatedRails";
const ShareDialog = lazy(() => import("@/components/ShareDialog").then((m) => ({ default: m.ShareDialog })));

const listingQuery = (id: string) =>
  queryOptions({
    queryKey: ["listing", id],
    queryFn: () => fetchListingById({ data: { id } }),
    staleTime: 0,
    retry: false,
  });

function formatEuro(cents: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);
}

export const Route = createFileRoute("/listing/$id")({
  loader: async ({ params, context }) => {
    await context.queryClient.prefetchQuery(listingQuery(params.id)).catch(() => {});
  },
  head: () => ({
    meta: [
      { title: "Service-Angebot — CreaHQ" },
      { name: "description", content: "Service-Paket mit Briefing, Lieferung und 10 Tagen Treuhand auf CreaHQ." },
      { property: "og:title", content: "Service-Angebot — CreaHQ" },
      { property: "og:description", content: "Service-Paket mit Briefing, Lieferung und 10 Tagen Treuhand auf CreaHQ." },
      { property: "og:type", content: "product" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ListingPage,
  errorComponent: ({ error }) => (
    <div className="p-10 text-center text-sm text-muted-foreground">{(error as Error).message}</div>
  ),
  notFoundComponent: () => (
    <div className="p-10 text-center text-sm text-muted-foreground">Service-Angebot nicht gefunden oder derzeit nicht öffentlich verfügbar.</div>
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
  useEffect(() => setHydrated(true), []);
  const { data, error, isError, isFetching } = useQuery({
    ...listingQuery(id),
    refetchOnMount: "always",
  });
  if (isError) {
    return <div className="page-shell py-20 text-center text-sm text-muted-foreground">{(error as Error).message}</div>;
  }
  if (!data && (!hydrated || isFetching)) {
    return <div className="page-shell py-20 text-center text-sm text-muted-foreground">Angebot wird geladen …</div>;
  }
  if (!data) {
    return <div className="page-shell py-20 text-center text-sm text-muted-foreground">Service-Angebot nicht gefunden oder derzeit nicht öffentlich verfügbar.</div>;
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
  const [shareOpen, setShareOpen] = useState(false);
  const [isFav, setIsFav] = useState(false);
  const [activeImg, setActiveImg] = useState(0);
  const { data: offer, isLoading: offerLoading } = useQuery({
    queryKey: ["service-offer", l.id],
    queryFn: () => fetchServiceOffer({ data: { listingId: l.id } }),
    staleTime: 30_000,
  });
  const packages = offer?.packages ?? [];
  const [selectedId, setSelectedId] = useState<string>("");
  const selected: ServicePackage | undefined =
    packages.find((pkg) => pkg.id === selectedId) ?? packages[0];

  useEffect(() => {
    if (packages.length && !packages.some((pkg) => pkg.id === selectedId)) {
      setSelectedId(packages[0]!.id);
    }
  }, [packages, selectedId]);

  useEffect(() => {
    void recordCreatorAnalytics("listing_view", l.id).catch((error: unknown) => {
      console.warn("Angebotsaufruf konnte nicht erfasst werden.", error);
    });
  }, [l.id]);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data: fav } = await supabase
        .from("favorites")
        .select("id")
        .eq("user_id", u.user.id)
        .eq("listing_id", l.id)
        .maybeSingle();
      if (active) setIsFav(Boolean(fav));
    })();
    return () => {
      active = false;
    };
  }, [l.id]);

  async function toggleFavorite() {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) {
      toast.error("Bitte melde dich an, um Favoriten zu speichern.");
      return;
    }
    if (isFav) {
      await supabase.from("favorites").delete().eq("user_id", u.user.id).eq("listing_id", l.id);
      setIsFav(false);
    } else {
      await supabase.from("favorites").insert({ user_id: u.user.id, listing_id: l.id });
      setIsFav(true);
    }
  }

  function addSelectedToCart() {
    if (!selected) {
      toast.error("Dieses Angebot hat noch kein buchbares Paket.");
      return;
    }
    addItem({
      id: l.id,
      title: l.title,
      price_cents: selected.price_cents,
      cover_url: l.cover_url,
      kind: "service",
      package_id: selected.id,
      package_name: selected.name,
      license_type: "standard",
    });
    void recordCreatorAnalytics("cart_add", l.id).catch((error: unknown) => {
      console.warn("Warenkorb-Aktion konnte nicht erfasst werden.", error);
    });
    toast.success(`${selected.name}-Paket im Warenkorb.`);
  }

  function buyNow() {
    addSelectedToCart();
    navigate({ to: "/warenkorb" });
  }

  const gallery = (l.images ?? []).filter(Boolean);
  const allImages = gallery.length > 0 ? gallery : l.cover_url ? [l.cover_url] : [];
  const seller = l.seller;
  const activeSeller = seller ?? null;

  return (
    <main className="page-shell pb-24 pt-8">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand-ink">
              {l.category ?? "Kreative Services"}
            </span>
            <span className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-muted-foreground">
              Service mit Briefing & Treuhand
            </span>
          </div>

          <div>
            <h1 className="font-display text-3xl font-black tracking-tight text-brand-ink sm:text-4xl">{l.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              {activeSeller?.display_name ? <span>{activeSeller.display_name}</span> : null}
              <ListingReviews listingId={l.id} />
            </div>
          </div>

          {allImages.length > 0 ? (
            <ListingGallery
              images={allImages}
              title={l.title}
              activeIndex={Math.min(activeImg, allImages.length - 1)}
              onActiveChange={setActiveImg}
            />
          ) : (
            <div className="grid aspect-square w-full place-items-center rounded-2xl border border-border bg-brand-soft/40 text-muted-foreground">
              <Package className="h-16 w-16" />
            </div>
          )}

          <section className="rounded-3xl border border-border bg-card p-5 sm:p-6">
            <h2 className="font-display text-xl font-black text-brand-ink">Über diesen Service</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-6 text-brand-ink/80">
              {l.description || "Der Anbieter beschreibt die Leistung in den Paketen."}
            </p>
            {(offer?.requirements.length ?? 0) > 0 && (
              <div className="mt-5 border-t border-border pt-4">
                <h3 className="text-sm font-bold text-brand-ink">Briefing nach dem Kauf</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Damit die Lieferfrist starten kann, beantwortest du diese Fragen:
                </p>
                <ul className="mt-2 space-y-1.5 text-sm text-brand-ink/80">
                  {offer!.requirements.map((req) => (
                    <li key={req.id} className="flex items-start gap-2">
                      <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                      <span>
                        {req.question}
                        {!req.required && <span className="text-muted-foreground"> (optional)</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <RelatedRails
            id={l.id}
            sellerId={l.seller_id}
            category={l.category}
            sellerName={activeSeller?.display_name ?? "Creator"}
            sellerHandle={activeSeller?.handle}
          />
        </div>

        <aside className="lg:sticky lg:top-6 lg:self-start">
          <div className="rounded-3xl border border-border bg-card p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand">Service-Paket</p>
                <p className="mt-1 font-display text-3xl font-black text-brand-ink">
                  {selected ? formatEuro(selected.price_cents) : "—"}
                </p>
              </div>
              <div className="flex gap-1">
                <button
                  type="button"
                  aria-label="Favorit"
                  onClick={toggleFavorite}
                  className="grid h-10 w-10 place-items-center rounded-full border border-border text-muted-foreground hover:border-brand hover:text-brand"
                >
                  <Heart className={`h-4 w-4 ${isFav ? "fill-current text-brand" : ""}`} />
                </button>
                <button
                  type="button"
                  aria-label="Teilen"
                  onClick={() => setShareOpen(true)}
                  className="grid h-10 w-10 place-items-center rounded-full border border-border text-muted-foreground hover:border-brand hover:text-brand"
                >
                  <Share2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {offerLoading ? (
              <div className="mt-4 h-32 animate-pulse rounded-2xl bg-brand-soft/50" />
            ) : packages.length === 0 ? (
              <p className="mt-4 rounded-2xl bg-secondary px-4 py-3 text-sm font-semibold text-secondary-foreground">
                Für dieses Angebot sind noch keine Pakete hinterlegt.
              </p>
            ) : (
              <div className="mt-4 grid gap-2.5">
                {packages.map((pkg) => {
                  const active = selected?.id === pkg.id;
                  return (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => setSelectedId(pkg.id)}
                      aria-pressed={active}
                      className={`rounded-2xl border p-4 text-left transition-colors ${
                        active
                          ? "border-brand bg-brand-soft/60"
                          : "border-border bg-background hover:border-brand/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-black text-brand-ink">{pkg.name}</span>
                        <span className="text-sm font-black text-brand">{formatEuro(pkg.price_cents)}</span>
                      </div>
                      {pkg.description && (
                        <p className="mt-1 text-xs leading-5 text-muted-foreground">{pkg.description}</p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold text-brand-ink/75">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" /> {pkg.delivery_days} Tage Lieferzeit
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <RefreshCw className="h-3.5 w-3.5" /> {pkg.revisions} Überarbeitungen
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {selected && (
              <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold text-muted-foreground">
                <span>{selected.delivery_days} Tage Lieferzeit</span>
                <span>·</span>
                <span>{selected.revisions} Überarbeitungen inklusive</span>
              </div>
            )}

            <button
              type="button"
              onClick={buyNow}
              disabled={!selected}
              className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShoppingCart className="h-4 w-4" /> Jetzt kaufen
            </button>
            <button
              type="button"
              onClick={addSelectedToCart}
              disabled={!selected}
              className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-border px-5 text-sm font-bold text-brand-ink transition-colors hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
            >
              In den Warenkorb
            </button>

            <div className="mt-4 rounded-2xl border border-border bg-background p-3.5 text-xs leading-5 text-muted-foreground">
              <p className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                <span>
                  Bezahlung über CreaHQ. Das Geld bleibt 10 Tage in Treuhand, bis du die Lieferung abnimmst
                  oder die Frist abläuft.
                </span>
              </p>
              <p className="mt-2">
                Erst Briefing, dann Lieferfrist, dann Lieferung und Überarbeitung. Die CreaHQ-Schutzgebühr
                kommt im Checkout auf den Kaufpreis.
              </p>
            </div>

            <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
              <span>Angebot melden</span>
              <ReportButton targetType="listing" targetId={l.id} label="Melden" />
            </div>
          </div>

          {seller && <SellerBox seller={seller} />}
        </aside>
      </div>
      {shareOpen && (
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
      )}
    </main>
  );
}

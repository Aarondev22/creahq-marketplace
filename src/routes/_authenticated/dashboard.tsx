import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { Plus, Trash2, Eye, Store, ShoppingBag, TrendingUp, Package, Wallet, Truck, Heart, Pause, Play, Download, Star, Pencil, Tag, LayoutDashboard, ArrowRight, Sparkles, BadgeCheck, Crown, Copy, Check, KeyRound, Receipt, ImagePlus, X, Users, FileText, Gavel } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { fetchMySales, addShipment, type MySale } from "@/lib/shipments.functions";
import { ORDER_PROBLEM_REASONS } from "@/lib/reports";
import { decideOrderDispute, openOrderDisputes } from "@/lib/order-disputes.functions";
import { createReview, MAX_REVIEW_IMAGES, uploadReviewImage, validateReviewImage } from "@/lib/reviews";
import { createOrderDownloadUrl } from "@/lib/order-downloads.functions";
import { downloadFileInBrowser } from "@/lib/browser-download";
import { fetchMyOrders, ORDER_STATUS_LABEL, type MyOrderDetail, type MyOrderItem, type MyOrderItemFile } from "@/lib/orders.functions";
import { licenseTypeLabel } from "@/lib/license-pricing";
import { ESCROW_DAYS, escrowState } from "@/lib/escrow";
import { calculateOrderBumpSplit, feeForSale, feeProgress, sellerPayoutCents } from "@/lib/fees";
import { ShopCodes } from "@/components/ShopCodes";
import { OrderReceiptDialog } from "@/components/OrderReceiptDialog";
import { deleteListingOwn, fetchSellerStatus, keepListingActive, saveSellerPayoutDetails, setSellerListingStatus, updateStorageAddon } from "@/lib/seller.functions";
import { SALES_FOR_LISTING_UPGRADE, formatStorageUsage, getEffectiveStorageQuotaBytes, getStorageQuotaLabel } from "@/lib/listing-limits";
import { evaluateListingLifecycle, inactivityReference } from "@/lib/lifecycle-rules";
import { StorageAddonPicker } from "@/components/StorageAddonPicker";
import { fetchReferralOverview, type ReferralOverview } from "@/lib/referral.functions";
import { buildReferralLink } from "@/lib/referral-rules";
import { fetchMyInvoices, type MyInvoicesData } from "@/lib/invoices.functions";
import { buildMonthlyInvoiceHtml, buildReceiptHtml } from "@/lib/receipt";
import { PRO_MONTHLY_PRICE_LABEL } from "@/lib/tax-rules";
const OperatorDashboard = lazy(() => import("@/components/OperatorDashboard").then((m) => ({ default: m.OperatorDashboard })));
import { buildCsv, dac7Progress, vatLimitProgress } from "@/lib/tax-rules";
import { fetchCreatorAnalytics, type CreatorAnalyticsEvent } from "@/lib/creator-analytics.functions";
import {
  cancelListingSubscription,
  fetchMyListingSubscriptions,
  type BuyerListingSubscription,
} from "@/lib/subscriptions.functions";
import { fetchMyAuctions, type MyAuction, type MyBid } from "@/lib/auctions.functions";
import { auctionPhase, formatTimeLeft } from "@/lib/auction-rules";
import { createListingBoostCheckout, fetchBoostPrice } from "@/lib/boost.functions";
import { BOOST_DURATION_DAYS, BOOST_LABEL, BOOST_PRICE_CENTS } from "@/lib/boost-rules";
import { formatPublishDateLocal } from "@/lib/scheduled-publish-rules";
import { fetchMyServiceOrders, type ServiceOrderSummary } from "@/lib/services.functions";
import { SERVICE_ORDER_STATUS_LABEL } from "@/lib/service-rules";

const TABS = ["overview", "listings", "favorites", "orders", "sales", "invoices", "referrals", "vouchers"] as const;

export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: (search: Record<string, unknown>) => ({
    tab: (TABS as readonly string[]).includes(String(search.tab)) ? (String(search.tab) as Tab) : ("overview" as Tab),
  }),
  head: () => ({
    meta: [
      { title: "Dashboard — CreaHQ" },
      { name: "description", content: "Verwalte deine Listings, Verkäufe und Favoriten auf CreaHQ." },
      { property: "og:title", content: "Dashboard — CreaHQ" },
      { property: "og:description", content: "Verwalte deine Listings, Verkäufe und Favoriten auf CreaHQ." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});


type MyListing = { id: string; title: string; price_cents: number; status: string; moderation_status: string; kind: "digital" | "service"; cover_url: string | null; favorites_count: number; created_at: string; moderation_note?: string | null; pause_reason?: string | null; paused_until?: string | null; lifecycle_reset_at?: string | null; boosted_until?: string | null; boosted_at?: string | null; publish_at?: string | null };
type MyOrder = MyOrderDetail;
type OrderReport = { target_id: string; status: string; reason: string };

function trackingUrl(carrier: string, nr: string) {
  const n = encodeURIComponent(nr);
  switch (carrier) {
    case "DHL": case "Deutsche Post": return `https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=${n}`;
    case "Hermes": return `https://www.myhermes.de/empfangen/sendungsverfolgung/sendungsinformation#${n}`;
    case "DPD": return `https://tracking.dpd.de/status/de_DE/parcel/${n}`;
    case "UPS": return `https://www.ups.com/track?tracknum=${n}`;
    default: return `https://www.google.com/search?q=${encodeURIComponent(carrier + " " + nr)}`;
  }
}
type FavRow = {
  id: string;
  listing: {
    id: string;
    title: string;
    price_cents: number;
    cover_url: string | null;
    status: string;
    moderation_status: string;
    kind: "digital" | "service";
  } | null;
};
type Tab = "overview" | "listings" | "auctions" | "favorites" | "orders" | "sales" | "invoices" | "referrals" | "vouchers";

const ROLE_LABELS: Record<string, string> = { buyer: "Käufer", seller: "Verkäufer", admin: "Admin", founder: "Founder" };

function Dashboard() {
  const { roles, isAdmin } = useAuth();
  const [view, setView] = useState<"operator" | "normal">("operator");
  const [listings, setListings] = useState<MyListing[]>([]);
  const [orders, setOrders] = useState<MyOrder[]>([]);
  const [serviceOrders, setServiceOrders] = useState<ServiceOrderSummary[]>([]);
  const [adultChecked, setAdultChecked] = useState(false);
  const [favorites, setFavorites] = useState<FavRow[]>([]);
  const [sales, setSales] = useState<MySale[]>([]);
  const [revenueCents, setRevenueCents] = useState(0);
  const [creatorTipRevenueCents, setCreatorTipRevenueCents] = useState(0);
  const [salesCount, setSalesCount] = useState(0);
  const [chartData, setChartData] = useState<{ date: string; revenue: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPro, setIsPro] = useState(false);
  const [listingQuota, setListingQuota] = useState<{ activeListings: number; listingLimit: number; completedSales: number } | null>(null);
  const [sellerInfo, setSellerInfo] = useState<{
    payoutEnabled: boolean;
    payoutName: string;
    payoutAddress: string;
    payoutIban: string;
    payoutStripeAccount: string;
    storageUsedBytes: number;
    extraStorageSteps: number;
    storageQuotaBytes: number;
    storageQuotaLabel: string;
    storageAddonMonthlyCents: number;
  } | null>(null);
  const [payoutFormOpen, setPayoutFormOpen] = useState(false);
  const [payoutSaving, setPayoutSaving] = useState(false);
  const [payoutForm, setPayoutForm] = useState({ name: "", address: "", iban: "", stripeAccount: "" });
  const [creatorAnalytics, setCreatorAnalytics] = useState<CreatorAnalyticsEvent[]>([]);
  const [subscriptions, setSubscriptions] = useState<BuyerListingSubscription[]>([]);
  const [cancellingSubscriptionId, setCancellingSubscriptionId] = useState<string | null>(null);
  const [auctionsData, setAuctionsData] = useState<{ selling: MyAuction[]; bids: MyBid[] }>({ selling: [], bids: [] });
  const [auctionsTick, setAuctionsTick] = useState(() => new Date());
  const [selectedAnalyticsListingId, setSelectedAnalyticsListingId] = useState<string | null>(null);
  const updateListingStatus = useServerFn(setSellerListingStatus);
  const keepListing = useServerFn(keepListingActive);
  const saveStorageAddon = useServerFn(updateStorageAddon);
  const loadBoostPrice = useServerFn(fetchBoostPrice);
  const [savingAddon, setSavingAddon] = useState(false);
  const [boostingId, setBoostingId] = useState<string | null>(null);
  const [boostPriceCents, setBoostPriceCents] = useState(BOOST_PRICE_CENTS);
  const queryClient = useQueryClient();
  const invalidatePublicListings = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["top-week"] }),
    queryClient.invalidateQueries({ queryKey: ["fresh"] }),
    queryClient.invalidateQueries({ queryKey: ["pro-spotlight"] }),
    queryClient.invalidateQueries({ queryKey: ["hidden-gems"] }),
    queryClient.invalidateQueries({ queryKey: ["search"] }),
    queryClient.invalidateQueries({ queryKey: ["related"] }),
  ]);
  const { tab } = Route.useSearch();
  const navigate = useNavigate();
  const setTab = (t: Tab) => navigate({ to: "/dashboard", search: { tab: t }, resetScroll: false });

  useEffect(() => {
    let active = true;
    loadBoostPrice()
      .then((result) => {
        if (active) setBoostPriceCents(result.priceCents);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  async function load() {
    setLoading(true);
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;

    const listingsBaseCols = "id,title,price_cents,status,moderation_status,kind,cover_url,favorites_count,created_at";
    const listingsFullQuery = await supabase
      .from("listings")
      .select(`${listingsBaseCols},moderation_note,pause_reason,paused_until,lifecycle_reset_at,boosted_until,boosted_at,publish_at`)
      .eq("seller_id", u.user.id)
      .order("created_at", { ascending: false });
    const listingsResult = listingsFullQuery.error && /pause_reason|paused_until|lifecycle_reset_at|moderation_note|boosted_until|boosted_at|publish_at/.test(listingsFullQuery.error.message ?? "")
      ? await supabase.from("listings").select(listingsBaseCols).eq("seller_id", u.user.id).order("created_at", { ascending: false })
      : listingsFullQuery;
    const [{ data: l }, { data: favs }, mySales, analytics, mySubscriptions, myOrders, myAuctions, myServiceOrders] = await Promise.all([
      Promise.resolve({ data: listingsResult.data }),
      supabase.from("favorites").select("id, listing:listings(id,title,price_cents,cover_url,status,moderation_status,kind)").eq("user_id", u.user.id).not("listing_id", "is", null).order("created_at", { ascending: false }),
      fetchMySales().catch((error: unknown) => {
        console.warn("Creator sales unavailable; showing the empty state.", error);
        return [] as MySale[];
      }),
      fetchCreatorAnalytics().catch((error: unknown) => {
        console.warn("Creator analytics unavailable; showing the empty state.", error);
        return [] as CreatorAnalyticsEvent[];
      }),
      fetchMyListingSubscriptions().catch((error: unknown) => {
        console.warn("Listing subscriptions unavailable; showing the empty state.", error);
        return [] as BuyerListingSubscription[];
      }),
      fetchMyOrders().catch((error: unknown) => {
        console.warn("Orders unavailable; showing the empty state.", error);
        return [] as MyOrderDetail[];
      }),
      fetchMyAuctions().catch((error: unknown) => {
        console.warn("Auctions unavailable; showing the empty state.", error);
        return { selling: [] as MyAuction[], bids: [] as MyBid[] };
      }),
      fetchMyServiceOrders().catch((error: unknown) => {
        console.warn("Service orders unavailable; showing the empty state.", error);
        return [] as ServiceOrderSummary[];
      }),
    ]);

    setListings((l ?? []) as MyListing[]);
    const { data: plan } = await supabase
      .from("profiles")
      .select("is_pro,pro_expires_at")
      .eq("id", u.user.id)
      .maybeSingle();
    setIsPro(Boolean(plan?.is_pro && (!plan.pro_expires_at || new Date(plan.pro_expires_at).getTime() > Date.now())));
    setOrders(myOrders);
    setServiceOrders(myServiceOrders);
    setFavorites((favs ?? []) as unknown as FavRow[]);
    setSales(mySales);
    setCreatorAnalytics(analytics);
    setSubscriptions(mySubscriptions);
    setAuctionsData(myAuctions);
    const tipRevenue = mySales.reduce((sum, sale) => sum + sale.creator_tip_cents, 0);
    const rev = mySales.reduce(
      (sum, sale) => sum + sale.unit_price_cents * sale.qty + sale.shipping_cents + sale.creator_tip_cents,
      0,
    );
    setRevenueCents(rev);
    setCreatorTipRevenueCents(tipRevenue);
    setSalesCount(mySales.reduce((sum, sale) => sum + sale.qty, 0));

    const days: { date: string; revenue: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const dayRevenue = mySales
        .filter((sale) => sale.created_at.slice(0, 10) === key)
        .reduce(
          (sum, sale) => sum + sale.unit_price_cents * sale.qty + sale.shipping_cents + sale.creator_tip_cents,
          0,
        );
      days.push({ date: key.slice(5), revenue: dayRevenue / 100 });
    }
    setChartData(days);

    try {
      const status = await fetchSellerStatus();
      setListingQuota({ activeListings: status.activeListings, listingLimit: status.listingLimit, completedSales: status.completedSales });
      setSellerInfo({
        payoutEnabled: status.payoutEnabled,
        payoutName: status.payoutName,
        payoutAddress: status.payoutAddress,
        payoutIban: status.payoutIban,
        payoutStripeAccount: status.payoutStripeAccount,
        storageUsedBytes: status.storageUsedBytes,
        extraStorageSteps: status.extraStorageSteps,
        storageQuotaBytes: status.storageQuotaBytes,
        storageQuotaLabel: status.storageQuotaLabel,
        storageAddonMonthlyCents: status.storageAddonMonthlyCents,
      });
      setPayoutForm({
        name: status.payoutName,
        address: status.payoutAddress,
        iban: status.payoutIban,
        stripeAccount: status.payoutStripeAccount,
      });
    } catch {
      setListingQuota(null);
      setSellerInfo(null);
    }

    setLoading(false);
  }

  useEffect(() => { load(); }, []);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setAuctionsTick(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  async function deleteListing(id: string) {
    if (!confirm("Wirklich löschen? Die Produktdateien werden sofort aus dem Speicher entfernt.")) return;
    try {
      const removedBytes = listings.find((l) => l.id === id) ? 0 : 0;
      await deleteListingOwn({ data: { id } });
      toast.success("Gelöscht.");
      setListings((l) => l.filter((x) => x.id !== id));
      if (removedBytes) setSellerInfo((s) => (s ? { ...s, storageUsedBytes: s.storageUsedBytes } : s));
      void load();
      void invalidatePublicListings();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Produkt konnte nicht gelöscht werden.");
    }
  }

  async function savePayout() {
    if (payoutSaving) return;
    if (!adultChecked) {
      toast.error("Bitte bestätige, dass du mindestens 18 Jahre alt bist oder eine Einwilligung deiner Erziehungsberechtigten vorliegt.");
      return;
    }
    setPayoutSaving(true);
    try {
      await saveSellerPayoutDetails({ data: { ...payoutForm, adultConfirmed: true } });
      setSellerInfo((s) => (s ? { ...s, ...payoutForm, payoutEnabled: true } : s));
      setPayoutFormOpen(false);
      toast.success("Auszahlung aktiviert.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Auszahlungsdaten konnten nicht gespeichert werden.");
    } finally {
      setPayoutSaving(false);
    }
  }

  async function startBoost(id: string) {
    if (boostingId) return;
    setBoostingId(id);
    try {
      const result = await createListingBoostCheckout({ data: { listingId: id } });
      window.location.assign(result.url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Boost konnte nicht gestartet werden.");
      setBoostingId(null);
    }
  }

  async function toggleListingStatus(id: string, status: string) {
    const next = status === "published" ? "draft" : "published";
    try {
      await updateListingStatus({ data: { id, status: next } });
    } catch (error) {
      return toast.error(error instanceof Error ? error.message : "Produktstatus konnte nicht geändert werden.");
    }
    toast.success(next === "published" ? "Listing ist wieder aktiv." : "Listing pausiert.");
    setListings((l) => l.map((x) => (x.id === id ? { ...x, status: next } : x)));
    void invalidatePublicListings();
  }


  async function changeStorageAddon(steps: number) {
    if (savingAddon) return;
    setSavingAddon(true);
    try {
      const result = await saveStorageAddon({ data: { steps } });
      if (result.url) {
        window.location.assign(result.url);
        return;
      }
      setSellerInfo((s) => (s ? {
        ...s,
        extraStorageSteps: result.steps,
        storageQuotaBytes: result.quotaBytes,
        storageQuotaLabel: result.quotaLabel,
        storageAddonMonthlyCents: result.monthlyCents,
      } : s));
      if (result.pausedListingIds.length) {
        toast.warning(`${result.pausedListingIds.length} Produkt(e) wurden wegen des Speicherlimits pausiert und nicht gelöscht.`);
        void load();
      } else {
        toast.success("Speicher-Add-on gespeichert.");
      }
      void invalidatePublicListings();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Speicher-Add-on konnte nicht gespeichert werden.");
    } finally {
      setSavingAddon(false);
    }
  }

  async function reactivateListing(l: MyListing) {
    try {
      const result = await keepListing({ data: { id: l.id } });
      setListings((current) => current.map((item) => item.id === l.id ? {
        ...item,
        status: result.status,
        moderation_note: null,
        pause_reason: null,
        lifecycle_reset_at: result.lifecycleResetAt,
      } : item));
      setListingQuota((q) => (q ? { ...q, activeListings: q.activeListings + 1 } : q));
      toast.success("Produkt behalten und Timer zurückgesetzt.");
      void invalidatePublicListings();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Produkt konnte nicht reaktiviert werden.");
    }
  }

  async function removeFavorite(favId: string) {
    const { error } = await supabase.from("favorites").delete().eq("id", favId);
    if (error) return toast.error(error.message);
    setFavorites((f) => f.filter((x) => x.id !== favId));
    toast.success("Aus Favoriten entfernt.");
  }

  async function cancelSubscription(subscriptionId: string) {
    if (!confirm("Möchtest du dieses Abo zum Ende des aktuellen Abrechnungszeitraums kündigen?")) return;
    setCancellingSubscriptionId(subscriptionId);
    try {
      await cancelListingSubscription({ data: { subscriptionId } });
      setSubscriptions((current) => current.map((subscription) =>
        subscription.id === subscriptionId
          ? { ...subscription, cancel_at_period_end: true }
          : subscription,
      ));
      toast.success("Die Kündigung ist zum Ende des Abrechnungszeitraums vorgemerkt.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Das Abo konnte nicht gekündigt werden.");
    } finally {
      setCancellingSubscriptionId(null);
    }
  }


  const publishedCount = listings.filter((l) => l.status === "published" && l.moderation_status === "approved" && l.kind === "service").length;
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const salesThisMonth = sales
    .filter((sale) => new Date(sale.created_at).getTime() >= monthStart.getTime())
    .reduce((sum, sale) => sum + sale.qty, 0);
  const feeInfo = feeProgress(salesThisMonth, isPro);
  const currentYear = new Date().getFullYear();
  const yearSales = sales.filter((sale) => new Date(sale.created_at).getFullYear() === currentYear);
  const annualGrossCents = yearSales.reduce(
    (sum, sale) => sum + sale.unit_price_cents * sale.qty + sale.shipping_cents + (sale.creator_tip_cents ?? 0),
    0,
  );
  const annualSalesCount = yearSales.reduce((sum, sale) => sum + sale.qty, 0);
  const annualVat = vatLimitProgress(annualGrossCents);
  const annualDac7 = dac7Progress(annualSalesCount, annualGrossCents);
  const feeMotivationText =
    feeInfo.nextRatePct !== null
      ? `${salesThisMonth} Verkäufe diesen Monat · noch ${feeInfo.salesToNext} bis zur nächsten Stufe (−1 %)`
      : `${salesThisMonth} Verkäufe diesen Monat · höchste Stufe erreicht`;
  const analyticsByDay = new Map<string, { shopViews: number; listingViews: number; cartAdds: number }>();
  const analyticsByListing = new Map<string, { views: number; cartAdds: number }>();
  const analyticsByListingDay = new Map<string, { views: number; cartAdds: number }>();
  for (const event of creatorAnalytics) {
    const daily = analyticsByDay.get(event.event_date) ?? { shopViews: 0, listingViews: 0, cartAdds: 0 };
    if (event.event_type === "shop_view") daily.shopViews += event.event_count;
    if (event.event_type === "listing_view") daily.listingViews += event.event_count;
    if (event.event_type === "cart_add") daily.cartAdds += event.event_count;
    analyticsByDay.set(event.event_date, daily);

    if (event.listing_id) {
      const listing = analyticsByListing.get(event.listing_id) ?? { views: 0, cartAdds: 0 };
      if (event.event_type === "listing_view") listing.views += event.event_count;
      if (event.event_type === "cart_add") listing.cartAdds += event.event_count;
      analyticsByListing.set(event.listing_id, listing);

      const dayKey = `${event.listing_id}:${event.event_date}`;
      const listingDay = analyticsByListingDay.get(dayKey) ?? { views: 0, cartAdds: 0 };
      if (event.event_type === "listing_view") listingDay.views += event.event_count;
      if (event.event_type === "cart_add") listingDay.cartAdds += event.event_count;
      analyticsByListingDay.set(dayKey, listingDay);
    }
  }
  const creatorAnalyticsChart: { date: string; dateKey: string; shopViews: number; listingViews: number; cartAdds: number }[] = [];
  for (let daysAgo = 29; daysAgo >= 0; daysAgo--) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - daysAgo);
    const key = date.toISOString().slice(0, 10);
    const counts = analyticsByDay.get(key);
    creatorAnalyticsChart.push({
      date: key.slice(5),
      dateKey: key,
      shopViews: counts?.shopViews ?? 0,
      listingViews: counts?.listingViews ?? 0,
      cartAdds: counts?.cartAdds ?? 0,
    });
  }
  const unitsSoldByListing = new Map<string, number>();
  for (const sale of sales) {
    unitsSoldByListing.set(sale.listing_id, (unitsSoldByListing.get(sale.listing_id) ?? 0) + sale.qty);
  }
  const bestSellingListing = listings
    .map((listing) => ({ listing, units: unitsSoldByListing.get(listing.id) ?? 0 }))
    .sort((a, b) => b.units - a.units)[0];
  const selectedAnalyticsListing = listings.find((listing) => listing.id === selectedAnalyticsListingId);
  const filteredAnalyticsChart = selectedAnalyticsListing
    ? creatorAnalyticsChart.map((day) => {
        const key = `${selectedAnalyticsListing.id}:${day.dateKey}`;
        const counts = analyticsByListingDay.get(key);
        return { ...day, shopViews: 0, listingViews: counts?.views ?? 0, cartAdds: counts?.cartAdds ?? 0 };
      })
    : creatorAnalyticsChart;
  const totalShopViews = filteredAnalyticsChart.reduce((sum, day) => sum + day.shopViews, 0);
  const totalListingViews = filteredAnalyticsChart.reduce((sum, day) => sum + day.listingViews, 0);
  const totalCartAdds = filteredAnalyticsChart.reduce((sum, day) => sum + day.cartAdds, 0);
  const totalLikes = selectedAnalyticsListing
    ? selectedAnalyticsListing.favorites_count
    : listings.reduce((sum, listing) => sum + listing.favorites_count, 0);

  const content = (
    <div className="page-shell py-8 sm:py-10">
      <header className="relative overflow-hidden rounded-[2rem] border border-border bg-gradient-to-br from-brand-soft via-card to-surface-warm p-6 sm:p-8">
        <span aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-brand/10 blur-2xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full bg-brand px-3 py-1 text-xs font-black uppercase tracking-widest text-primary-foreground">
                <Store className="h-3.5 w-3.5" /> Dein Headquarter
              </span>
              {roles.map((r) => (
                <span key={r} className="rounded-full border border-border bg-card/80 px-2.5 py-0.5 text-xs font-bold text-brand-ink backdrop-blur">
                  {ROLE_LABELS[r] ?? r}
                </span>
              ))}
              {isPro && (
                <span className="rounded-full bg-gold/20 px-2.5 py-0.5 text-xs font-black text-gold-foreground">PRO</span>
              )}
            </div>
            <h1 className="mt-3 font-display text-4xl font-black tracking-tight text-brand-ink sm:text-5xl">Dashboard</h1>
            <p className="mt-1.5 max-w-xl text-sm text-muted-foreground">Alles an einem Ort: Service-Angebote, Aufträge, Verkäufe und dein Shop-Wachstum.</p>
          </div>
          <Link
            to="/verkaufen/neu"
            search={{ edit: undefined }}
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-primary-foreground shadow-lg shadow-brand/20 transition-transform hover:scale-105"
          >
            <Plus className="h-4 w-4" /> Neues Service-Angebot
          </Link>
        </div>
      </header>

      {sellerInfo && !sellerInfo.payoutEnabled && (
        <section className="mt-4 rounded-3xl border border-gold/50 bg-gold/10 p-5" aria-label="Auszahlung aktivieren">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-base font-black text-brand-ink">Auszahlungen erfolgen 1× monatlich.</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Aktiviere deine Auszahlungsdaten, sobald du dein Guthaben abheben möchtest. Deine Wohnadresse bleibt aus dem öffentlichen Shop raus und wird nur intern für Auszahlung und Beleg genutzt.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPayoutFormOpen((open) => !open)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground"
            >
              <Wallet className="h-4 w-4" /> {payoutFormOpen ? "Formular schließen" : "Auszahlung aktivieren"}
            </button>
          </div>
          {payoutFormOpen && (
            <div className="mt-4 grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
              <label className="text-xs font-bold text-brand-ink">Name
                <input value={payoutForm.name} onChange={(e) => setPayoutForm((f) => ({ ...f, name: e.target.value }))} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm font-normal" placeholder="Vor- und Nachname / Firma" />
              </label>
              <label className="text-xs font-bold text-brand-ink">Anschrift
                <input value={payoutForm.address} onChange={(e) => setPayoutForm((f) => ({ ...f, address: e.target.value }))} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm font-normal" placeholder="Straße, PLZ, Ort, Land" />
              </label>
              <label className="text-xs font-bold text-brand-ink">IBAN
                <input value={payoutForm.iban} onChange={(e) => setPayoutForm((f) => ({ ...f, iban: e.target.value }))} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm font-normal" placeholder="DE00 0000 0000 0000 0000 00" />
              </label>
              <label className="text-xs font-bold text-brand-ink">Stripe-Connect-Konto (alternativ)
                <input value={payoutForm.stripeAccount} onChange={(e) => setPayoutForm((f) => ({ ...f, stripeAccount: e.target.value }))} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm font-normal" placeholder="acct_…" />
              </label>
              <p className="text-xs text-muted-foreground sm:col-span-2">Als gewerblicher Verkäufer erscheinen Name und Anschrift unter „Anbieter-Informationen“ am Produkt. Privat/Hobby-Creator: Adresse bleibt intern.</p>
              <label className="flex items-start gap-2.5 text-xs leading-5 text-brand-ink sm:col-span-2">
                <input
                  type="checkbox"
                  checked={adultChecked}
                  onChange={(event) => setAdultChecked(event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
                />
                <span>
                  Ich bestätige, dass ich mindestens 18 Jahre alt bin oder eine Einwilligung meiner Erziehungsberechtigten vorliegt.
                  Auszahlungen sind sonst nicht möglich; Angebote werden pausiert und offene Zahlungen gegebenenfalls erstattet.
                </span>
              </label>
              <div className="sm:col-span-2">
                <button type="button" onClick={() => void savePayout()} disabled={payoutSaving} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground disabled:opacity-50">
                  <Check className="h-4 w-4" /> {payoutSaving ? "Speichere …" : "Auszahlungsdaten speichern"}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {sellerInfo && (
        <section className="mt-4 rounded-3xl border border-border bg-card p-4" aria-label="Speicherverbrauch">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-brand-ink">
            <span>Speicher {isPro ? "· Pro" : "· Free"}</span>
            <span>{formatStorageUsage(sellerInfo.storageUsedBytes, isPro, sellerInfo.extraStorageSteps)} / Kontingent {sellerInfo.storageQuotaLabel || getStorageQuotaLabel(isPro, sellerInfo.extraStorageSteps)}</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface">
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${Math.min(100, Math.round((sellerInfo.storageUsedBytes / getEffectiveStorageQuotaBytes(isPro, sellerInfo.extraStorageSteps)) * 100))}%` }} />
          </div>
          {isPro && (
            <div className="mt-4">
              <StorageAddonPicker steps={sellerInfo.extraStorageSteps} onChange={(steps) => void changeStorageAddon(steps)} disabled={savingAddon} />
            </div>
          )}
        </section>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          tone="brand"
          icon={<Wallet className="h-5 w-5" />}
          label="Umsatz gesamt"
          value={`${(revenueCents / 100).toFixed(2)} €`}
          hint={`davon ${formatEuro(creatorTipRevenueCents)} Trinkgeld`}
        />
        <StatCard tone="emerald" icon={<TrendingUp className="h-5 w-5" />} label="Verkäufe" value={String(salesCount)} />
        <StatCard tone="sky" icon={<Package className="h-5 w-5" />} label="Aktive Listings" value={`${publishedCount} / ${listings.length}`} />
        <StatCard
          tone="amber"
          icon={<Tag className="h-5 w-5" />}
          label={
            listingQuota
              ? listingQuota.completedSales >= SALES_FOR_LISTING_UPGRADE
                ? `Produktlimit${isPro ? " · Pro" : " · Free"} · Upgrade aktiv`
                : `Produktlimit${isPro ? " · Pro" : " · Free"} · ${listingQuota.completedSales}/${SALES_FOR_LISTING_UPGRADE} Verkäufe bis Upgrade`
              : "Produktlimit"
          }
          value={listingQuota ? `${listingQuota.activeListings} / ${listingQuota.listingLimit}` : "–"}
        />
      </div>

      <section className="mt-4 rounded-3xl border border-brand/25 bg-brand-soft/30 px-5 py-4" aria-label="Tarif, Gebührenstufe und Pro">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-card text-brand">
              <Receipt className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Tarif · {isPro ? "Pro" : "Free"}</p>
              <h2 className="font-display text-base font-black leading-snug text-brand-ink sm:text-lg">{feeMotivationText}</h2>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-card px-3 py-1.5 text-xs font-bold text-brand">
            {feeInfo.ratePct} % Provision
          </span>
        </div>
        {!isPro && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-brand/15 pt-3">
            <p className="max-w-2xl text-sm text-muted-foreground">
              <span className="font-bold text-brand-ink">CreaHQ Pro · {PRO_MONTHLY_PRICE_LABEL} / Monat:</span>{" "}
              Startgebühr 10 % + 0,30 €, sinkt bis auf 5 %. Dazu 20 GB Speicher gesamt pro Konto, 10 Uploads pro Tag, Shop-Baukasten und Pro Spotlight.
            </p>
            <Link to="/pro" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground">
              Pro entdecken <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}
      </section>

      <section className="mt-4 grid gap-4 rounded-3xl border border-border bg-card p-5 sm:grid-cols-2" aria-label={`Jahresübersicht ${currentYear}`}>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-brand-ink">
            <span>Jahresumsatz {currentYear} · § 19 UStG</span>
            <span>{(annualGrossCents / 100).toFixed(2)} € / 100.000,00 €</span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface" role="progressbar" aria-valuenow={Math.round(annualVat.currentYearPercent)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${annualVat.currentYearPercent}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Vorjahresgrenze 25.000 € · Jahresgrenze 100.000 €. Keine Steuerberatung.
          </p>
          {annualVat.exceedsPrevYearLimit && (
            <p className="mt-2 text-xs font-semibold text-gold-foreground">
              Die 25.000 €-Grenze des Vorjahres ist überschritten. Bitte steuerlich prüfen.
            </p>
          )}
        </div>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-brand-ink">
            <span>DAC7-Fortschritt {currentYear}</span>
            <span>{annualDac7.reportable ? "Meldepflicht erreicht" : "Noch keine Meldepflicht"}</span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface">
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${Math.max(annualDac7.salesPercent, annualDac7.revenuePercent)}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Verkäufe: {annualSalesCount} / 30 · Umsatz: {(annualGrossCents / 100).toFixed(2)} € / 2.000,00 €
          </p>
        </div>
      </section>

      <nav aria-label="Dashboard-Bereiche" className="mt-8 flex snap-x snap-mandatory items-center gap-1.5 overflow-x-auto rounded-3xl border border-border bg-card p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <TabBtn icon={<LayoutDashboard className="h-4 w-4" />} label="Übersicht" active={tab === "overview"} onClick={() => setTab("overview")} />
        <TabBtn icon={<Package className="h-4 w-4" />} label="Meine Service-Angebote" active={tab === "listings"} onClick={() => setTab("listings")} />
        <TabBtn icon={<Heart className="h-4 w-4" />} label={`Favoriten (${favorites.length})`} active={tab === "favorites"} onClick={() => setTab("favorites")} />
        <TabBtn icon={<ShoppingBag className="h-4 w-4" />} label={`Service-Aufträge (${serviceOrders.length})`} active={tab === "orders"} onClick={() => setTab("orders")} />
        <TabBtn icon={<TrendingUp className="h-4 w-4" />} label="Meine Verkäufe" active={tab === "sales"} onClick={() => setTab("sales")} />
        <TabBtn icon={<FileText className="h-4 w-4" />} label="Rechnungen" active={tab === "invoices"} onClick={() => setTab("invoices")} />
        <TabBtn icon={<Users className="h-4 w-4" />} label="Freunde einladen" active={tab === "referrals"} onClick={() => setTab("referrals")} />
        <TabBtn icon={<Tag className="h-4 w-4" />} label="Gutscheine & Rabatte" active={tab === "vouchers"} onClick={() => setTab("vouchers")} />
      </nav>


      {tab === "overview" && (
        <>
          <ServiceOrdersSection orders={serviceOrders} />
          <section className="mt-6 rounded-3xl border border-border bg-card p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="inline-flex items-center gap-2 font-display text-xl font-black text-brand-ink"><TrendingUp className="h-5 w-5 text-brand" /> Umsatz — letzte 14 Tage</h2>
                <p className="mt-1 text-sm text-muted-foreground">Tagesumsatz inklusive Versand und Trinkgeld. Den Gesamtumsatz siehst du oben.</p>
              </div>
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={chartData}>
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip formatter={(v: number) => `${v.toFixed(2)} €`} />
                <Line type="monotone" dataKey="revenue" stroke="var(--brand)" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </section>

          <section className="mt-6 rounded-3xl border border-border bg-card p-5 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-black text-brand-ink">Shop- und Produktinteresse</h2>
                <p className="mt-1 text-sm text-muted-foreground">Ein Besucher wird je Produkt und Tag einmal gezählt · letzte 30 Tage</p>
              </div>
              <p className="rounded-full bg-surface px-3 py-1.5 text-xs font-bold text-brand-ink">
                Bestverkauft: {bestSellingListing?.units ? `${bestSellingListing.listing.title} · ${bestSellingListing.units} Stück` : "Noch keine Verkäufe"}
              </p>
            </div>
            <div className="mt-5">
              <p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">Statistik filtern</p>
              <div className="flex snap-x gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  type="button"
                  aria-pressed={!selectedAnalyticsListing}
                  onClick={() => setSelectedAnalyticsListingId(null)}
                  className={`flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-2xl px-3 text-left text-xs font-bold ${!selectedAnalyticsListing ? "bg-brand text-primary-foreground shadow-md shadow-brand/20" : "bg-surface text-brand-ink hover:bg-brand-soft"}`}
                >
                  <Store className="h-4 w-4 shrink-0" />
                  Alle Produkte (Gesamt-Performance)
                </button>
                {listings.map((listing) => (
                  <button
                    key={listing.id}
                    type="button"
                    aria-pressed={selectedAnalyticsListing?.id === listing.id}
                    onClick={() => setSelectedAnalyticsListingId(listing.id)}
                    title={listing.title}
                    className={`flex min-h-11 max-w-56 shrink-0 snap-start items-center gap-2 rounded-2xl px-2 text-left text-xs font-bold ${selectedAnalyticsListing?.id === listing.id ? "bg-brand text-primary-foreground shadow-md shadow-brand/20" : "bg-surface text-brand-ink hover:bg-brand-soft"}`}
                  >
                    {listing.cover_url
                      ? <img src={listing.cover_url} alt="" className="h-8 w-8 shrink-0 rounded-lg object-cover" />
                      : <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-card"><Package className="h-4 w-4 shrink-0" /></span>}
                    <span className="truncate">{listing.title}</span>
                  </button>
                ))}
              </div>
            </div>
            {creatorAnalytics.length === 0 ? (
              <div className="mt-5 rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
                <p className="font-semibold text-brand-ink">Noch keine Statistik-Daten vorhanden.</p>
                <p className="mt-1 text-sm text-muted-foreground">Aufrufe und Warenkorb-Aktionen erscheinen hier, sobald Besucher deine Produkte ansehen.</p>
              </div>
            ) : (
              <>
                <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <AnalyticsStat label="Shop-Aufrufe" value={selectedAnalyticsListing ? "–" : totalShopViews} />
                  <AnalyticsStat label="Produktaufrufe" value={totalListingViews} />
                  <AnalyticsStat label="In den Warenkorb" value={totalCartAdds} />
                  <AnalyticsStat label="Produkt-Likes" value={totalLikes} />
                </div>
                {selectedAnalyticsListing && <p className="mt-2 text-xs text-muted-foreground">Shop-Aufrufe sind nur für die Gesamt-Performance messbar; Produktaufrufe und Warenkorb-Aktionen beziehen sich auf das ausgewählte Listing.</p>}
                <div className="mt-6 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={filteredAnalyticsChart}>
                      <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Legend />
                      {!selectedAnalyticsListing && <Line type="monotone" dataKey="shopViews" name="Shop-Aufrufe" stroke="var(--brand)" strokeWidth={2} dot={false} />}
                      <Line type="monotone" dataKey="listingViews" name="Produktaufrufe" stroke="var(--color-chart-2)" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="cartAdds" name="Warenkorb" stroke="var(--color-chart-3)" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-sm">
                <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                  <tr><th className="py-2 pr-3">Produkt</th><th className="px-3 py-2">Aufrufe · 30 T.</th><th className="px-3 py-2">Warenkorb · 30 T.</th><th className="px-3 py-2">Likes</th><th className="py-2 pl-3">Verkauft</th></tr>
                </thead>
                <tbody>
                  {(selectedAnalyticsListing ? [selectedAnalyticsListing] : listings).map((listing) => {
                    const counts = analyticsByListing.get(listing.id);
                    return (
                      <tr key={listing.id} className="border-b border-border/70 last:border-0">
                        <td className="max-w-72 truncate py-2 pr-3 font-semibold text-brand-ink">{listing.title}</td>
                        <td className="px-3 py-2">{counts?.views ?? 0}</td>
                        <td className="px-3 py-2">{counts?.cartAdds ?? 0}</td>
                        <td className="px-3 py-2">{listing.favorites_count}</td>
                        <td className="py-2 pl-3">{unitsSoldByListing.get(listing.id) ?? 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="mt-6 grid gap-5 lg:grid-cols-2">
            <div className="rounded-3xl border border-border bg-card p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="inline-flex items-center gap-2 font-display text-xl font-black text-brand-ink"><Package className="h-5 w-5 text-brand" /> Neueste Listings</h2>
                <button type="button" onClick={() => setTab("listings")} className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">Alle ansehen <ArrowRight className="h-3.5 w-3.5" /></button>
              </div>
              {loading ? <div className="text-sm text-muted-foreground">Lade …</div> : listings.length === 0 ? <EmptyListings /> : (
                <ul className="space-y-2">
                  {listings.slice(0, 4).map((l) => (
                    <li key={l.id} className="flex items-center gap-3 rounded-2xl bg-surface px-3 py-2.5 text-sm">
                      <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand-soft">
                        {l.cover_url ? <img src={l.cover_url} alt="" className="h-full w-full object-cover" /> : <Package className="h-4 w-4 text-brand" />}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-semibold text-brand-ink">{l.title}</span>
                      <span className="shrink-0 text-xs font-bold text-brand">{(l.price_cents / 100).toFixed(2)} €</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-3xl border border-border bg-card p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="inline-flex items-center gap-2 font-display text-xl font-black text-brand-ink"><ShoppingBag className="h-5 w-5 text-brand" /> Letzte Bestellungen</h2>
                <button type="button" onClick={() => setTab("orders")} className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">Alle ansehen <ArrowRight className="h-3.5 w-3.5" /></button>
              </div>
              {orders.length === 0 ? <p className="rounded-2xl bg-surface px-4 py-6 text-center text-sm text-muted-foreground">Noch keine Bestellungen.</p> : (
                <ul className="space-y-2">
                  {orders.slice(0, 4).map((o) => {
                    const firstItem = o.items[0];
                    return (
                      <li key={o.id}>
                        <button
                          type="button"
                          onClick={() => setTab("orders")}
                          className="flex w-full items-center gap-3 rounded-2xl bg-surface px-3 py-2.5 text-left transition-colors hover:bg-brand-soft/50"
                        >
                          <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand-soft">
                            {firstItem?.cover_url ? (
                              <img src={firstItem.cover_url} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <Package className="h-4 w-4 text-brand" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold text-brand-ink">
                              {firstItem?.title ?? `Bestellung #${o.id.slice(0, 8)}`}
                              {o.items.length > 1 ? ` + ${o.items.length - 1} weitere` : ""}
                            </span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">
                              {new Date(o.created_at).toLocaleDateString("de-DE")} · {o.total_cents === 0 ? "Kostenlos" : formatEuro(o.total_cents)}
                            </span>
                          </span>
                          <span className="shrink-0 rounded-full bg-brand/10 px-2.5 py-1 text-xs font-bold text-brand">
                            {ORDER_STATUS_LABEL[o.status] ?? o.status}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
          <section className="mt-6 rounded-3xl border border-border bg-card p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 font-display text-xl font-black text-brand-ink"><Gavel className="h-5 w-5 text-brand" /> Auktionen</h2>
              <button type="button" onClick={() => setTab("auctions")} className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline">Alle ansehen <ArrowRight className="h-3.5 w-3.5" /></button>
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Meine Auktionen</p>
                {auctionsData.selling.length === 0 ? (
                  <p className="mt-2 rounded-2xl bg-surface px-4 py-5 text-center text-sm text-muted-foreground">
                    Noch keine Auktion. <Link to="/verkaufen/neu" search={{ edit: undefined }} className="font-bold text-brand underline">Jetzt starten</Link>
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {auctionsData.selling.slice(0, 3).map((auction) => {
                      const live = auctionPhase(auction.auction_ends_at, auctionsTick) === "live";
                      return (
                        <li key={auction.id}>
                          <Link to="/listing/$id" params={{ id: auction.id }} className="flex items-center gap-3 rounded-2xl bg-surface px-3 py-2.5 text-sm transition-colors hover:bg-brand-soft/50">
                            <span className="min-w-0 flex-1 truncate font-semibold text-brand-ink">{auction.title}</span>
                            <span className="shrink-0 text-xs font-bold text-brand">
                              {auction.auction_current_bid_cents ? formatEuro(auction.auction_current_bid_cents) : `ab ${formatEuro(auction.auction_start_cents ?? 0)}`}
                            </span>
                            <span className="shrink-0 rounded-full bg-card px-2 py-0.5 text-xs font-bold text-muted-foreground">
                              {auction.auction_sold_at ? "Bezahlt" : live ? formatTimeLeft(auction.auction_ends_at, auctionsTick) : "Beendet"}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Meine Gebote</p>
                {auctionsData.bids.length === 0 ? (
                  <p className="mt-2 rounded-2xl bg-surface px-4 py-5 text-center text-sm text-muted-foreground">Noch keine Gebote abgegeben.</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {auctionsData.bids.slice(0, 3).map((bid) => {
                      const leading = bid.auction_current_bid_cents === bid.my_amount_cents;
                      return (
                        <li key={bid.listing_id}>
                          <Link to="/listing/$id" params={{ id: bid.listing_id }} className="flex items-center gap-3 rounded-2xl bg-surface px-3 py-2.5 text-sm transition-colors hover:bg-brand-soft/50">
                            <span className="min-w-0 flex-1 truncate font-semibold text-brand-ink">{bid.title}</span>
                            <span className="shrink-0 text-xs font-bold text-brand">{formatEuro(bid.my_amount_cents)}</span>
                            <span className="shrink-0 rounded-full bg-card px-2 py-0.5 text-xs font-bold text-muted-foreground">
                              {bid.auction_sold_at ? (leading ? "Bezahlt" : "Beendet") : leading ? "Höchstgebot" : "Überboten"}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {subscriptions.length > 0 && (
          <section className="mt-6 rounded-3xl border border-border bg-card p-5 sm:p-6">
            <h2 className="inline-flex items-center gap-2 font-display text-xl font-black text-brand-ink"><Tag className="h-5 w-5 text-brand" /> Meine Monatsabos</h2>
            <p className="mt-2 rounded-2xl bg-surface px-4 py-3 text-xs text-muted-foreground">
              Monatliche Produkt-Abos werden nicht mehr angeboten. Bestehende Abos bleiben nutzbar und können hier gekündigt werden.
            </p>
            <ul className="mt-4 space-y-3">
                {subscriptions.map((subscription) => {
                  const periodEnd = subscription.current_period_end
                    ? new Date(subscription.current_period_end).toLocaleDateString("de-DE")
                    : null;
                  const statusLabel = subscription.cancel_at_period_end
                    ? `Kündigung vorgemerkt${periodEnd ? ` · Zugriff bis ${periodEnd}` : ""}`
                    : subscription.status === "active"
                      ? `Aktiv${periodEnd ? ` · nächster Zeitraum bis ${periodEnd}` : ""}`
                      : subscription.status === "past_due"
                        ? "Zahlung offen"
                        : subscription.status === "pending" || subscription.status === "incomplete"
                          ? "Checkout ausstehend"
                          : subscription.status;
                  return (
                    <li key={subscription.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface p-4">
                      <div>
                        <p className="font-semibold text-brand-ink">{subscription.listing_title}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {(subscription.unit_price_cents / 100).toFixed(2)} € / Monat
                          {" · "}Käuferschutz {(subscription.buyer_protection_cents / 100).toFixed(2)} € / Monat
                          {" · "}{statusLabel}
                        </p>
                      </div>
                      {["active", "trialing", "past_due"].includes(subscription.status) && !subscription.cancel_at_period_end && (
                        <button
                          type="button"
                          disabled={cancellingSubscriptionId === subscription.id}
                          onClick={() => void cancelSubscription(subscription.id)}
                          className="min-h-10 rounded-full border border-border px-4 text-xs font-bold text-brand-ink hover:border-destructive hover:text-destructive disabled:opacity-50"
                        >
                          {cancellingSubscriptionId === subscription.id ? "Kündige …" : "Abo kündigen"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
          </section>
          )}
        </>
      )}

      {tab === "auctions" && (
        <AuctionsTab selling={auctionsData.selling} bids={auctionsData.bids} now={auctionsTick} />
      )}

      {tab === "listings" && (
        <section className="mt-8">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="inline-flex items-center gap-2 font-display text-2xl font-black text-brand-ink"><Package className="h-5 w-5 text-brand" /> Meine Service-Angebote</h2>
              <p className="mt-1 text-sm text-muted-foreground">{listings.length} Service{listings.length === 1 ? "" : "s"} · {publishedCount} online</p>
            </div>
            <Link to="/verkaufen/neu" search={{ edit: undefined }} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-bold text-primary-foreground">
              <Plus className="h-4 w-4" /> Neues Service-Angebot
            </Link>
          </div>
          {loading ? <div className="text-sm text-muted-foreground">Lade …</div> : listings.length === 0 ? <EmptyListings /> : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {listings.map((l) => (
                <motion.div key={l.id} whileHover={{ y: -3 }} className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm transition-shadow hover:shadow-lg">
                  <div className="aspect-[4/3] bg-gradient-to-br from-brand-soft to-surface-warm">
                    {l.cover_url && <img src={l.cover_url} alt={l.title} className="h-full w-full object-cover" />}
                  </div>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="line-clamp-2 font-display text-base font-bold text-brand-ink">{l.title}</h3>
                      <span className="shrink-0 rounded-full bg-brand/10 px-2 py-0.5 text-xs font-bold text-brand">{(l.price_cents / 100).toFixed(2)} €</span>
                    </div>
                    <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-bold uppercase tracking-wider ${listingStatus(l).className}`}>
                      {listingStatus(l).label}
                    </span>
                    {l.publish_at && new Date(l.publish_at) > new Date() && (
                      <p className="mt-2 text-xs font-semibold text-muted-foreground">{formatPublishDateLocal(l.publish_at)}</p>
                    )}
                    {(() => {
                      const salesCount = unitsSoldByListing.get(l.id) ?? 0;
                      const lc = evaluateListingLifecycle({
                        salesCount,
                        lastActivityAt: inactivityReference({ createdAt: l.created_at, lifecycleResetAt: l.lifecycle_reset_at ?? null }),
                        status: l.status,
                      });
                      const storagePaused = l.pause_reason === "storage_limit" || l.moderation_note === "storage_limit";
                      const showHint =
                        storagePaused ||
                        lc.stage === "warn_60d" ||
                        lc.stage === "warn_delete_5d" ||
                        lc.stage === "eligible_for_delete" ||
                        lc.stage === "paused_inactive";
                      if (!showHint) return null;
                      const urgent = lc.stage === "warn_delete_5d" || lc.stage === "eligible_for_delete";
                      const message = storagePaused
                        ? "Pausiert: Speicherlimit überschritten. Das Produkt wurde nicht gelöscht."
                        : lc.stage === "warn_60d"
                          ? "Seit 2 Monaten ohne Verkauf. Nach 3 Monaten wird pausiert und nach 15 weiteren Tagen gelöscht – nur, wenn es nie verkauft wurde."
                          : lc.stage === "warn_delete_5d"
                            ? `Seit 3 Monaten ohne Verkauf pausiert. Löschung in ${lc.daysUntilDelete ?? 0} Tagen möglich, da noch nie verkauft. „Behalten / Reaktivieren“ verhindert das.`
                            : lc.stage === "eligible_for_delete"
                              ? "Zur Löschung freigegeben, weil es nie verkauft wurde. „Behalten / Reaktivieren“ verhindert die Löschung."
                              : salesCount > 0
                                ? "Pausiert/archiviert. Produkte mit mindestens einem Verkauf werden nie automatisch gelöscht – Alt-Käufer behalten ihren Download."
                                : "Pausiert wegen Inaktivität. Ohne Verkauf ist eine Löschung nach 15 Tagen möglich.";
                      return (
                        <div className={`mt-3 rounded-2xl border px-3 py-2 text-xs ${urgent ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-gold/50 bg-gold/10 text-brand-ink"}`}>
                          <p className="font-semibold">{message}</p>
                          <button
                            type="button"
                            onClick={() => void reactivateListing(l)}
                            className="mt-2 inline-flex min-h-9 items-center rounded-full bg-brand px-3 text-xs font-bold text-primary-foreground"
                          >
                            Behalten / Reaktivieren
                          </button>
                        </div>
                      );
                    })()}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link to="/verkaufen/neu" search={{ edit: l.id }} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border px-4 py-2 text-xs font-semibold text-brand-ink hover:border-brand hover:text-brand">
                        <Pencil className="h-4 w-4" /> Bearbeiten
                      </Link>
                      {l.kind === "digital" && l.status === "published" && l.moderation_status === "approved" ? (
                        <Link to="/listing/$id" params={{ id: l.id }} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-brand-soft px-4 py-2 text-xs font-semibold text-brand-ink hover:bg-brand hover:text-primary-foreground">
                          <Eye className="h-4 w-4" /> Ansehen
                        </Link>
                      ) : (
                        <span className="inline-flex min-h-11 items-center gap-1 rounded-full bg-surface px-4 py-2 text-xs font-semibold text-muted-foreground">
                          <Eye className="h-4 w-4" /> Nicht veröffentlicht
                        </span>
                      )}
                      <button disabled={l.kind !== "digital"} onClick={() => toggleListingStatus(l.id, l.status)} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border px-4 py-2 text-xs font-semibold text-brand-ink hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-50">
                        {l.status === "published" ? <><Pause className="h-4 w-4" /> Pausieren</> : <><Play className="h-4 w-4" /> Aktivieren</>}
                      </button>
                      {l.kind === "digital" && l.status === "published" && l.moderation_status === "approved" &&
                        !(l.publish_at && new Date(l.publish_at) > new Date()) &&
                        !(l.pause_reason === "admin_paused" && l.paused_until && new Date(l.paused_until) > new Date()) && (
                        l.boosted_until && new Date(l.boosted_until) > new Date() ? (
                          <span className="inline-flex min-h-11 items-center gap-1 rounded-full border border-brand/30 bg-brand-soft px-4 py-2 text-xs font-semibold text-brand-ink">
                            <Sparkles className="h-4 w-4" /> {BOOST_LABEL} aktiv bis {new Date(l.boosted_until).toLocaleDateString("de-DE")}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={boostingId !== null}
                            onClick={() => void startBoost(l.id)}
                            className="inline-flex min-h-11 items-center gap-1 rounded-full border border-brand/40 bg-brand-soft px-4 py-2 text-xs font-semibold text-brand-ink hover:bg-brand hover:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <Sparkles className="h-4 w-4" /> {boostingId === l.id ? "Boost wird vorbereitet …" : `Boost · ${BOOST_DURATION_DAYS} Tage · ${(boostPriceCents / 100).toFixed(2).replace(".", ",")} €`}
                          </button>
                        )
                      )}
                      <button onClick={() => deleteListing(l.id)} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-destructive/10 px-4 py-2 text-xs font-semibold text-destructive hover:bg-destructive/15">
                        <Trash2 className="h-4 w-4" /> Löschen
                      </button>
                    </div>

                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "favorites" && (
        <section className="mt-8">
          <div className="mb-5">
            <h2 className="inline-flex items-center gap-2 font-display text-2xl font-black text-brand-ink">
              <Heart className="h-5 w-5 text-brand" /> Deine Favoriten
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{favorites.filter((f) => f.listing).length} gespeicherte Produkt{favorites.filter((f) => f.listing).length === 1 ? "" : "e"}</p>
          </div>
          {favorites.filter((f) => f.listing).length === 0 ? (
            <div className="rounded-[2rem] border-2 border-dashed border-brand/30 bg-card/40 p-10 text-center">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand"><Heart className="h-6 w-6" /></span>
              <h2 className="mt-3 font-display text-lg font-bold text-brand-ink">Noch nichts favorisiert.</h2>
              <p className="mt-1 text-sm text-muted-foreground">Klick auf das Herz bei einem Produkt, dann landet es hier.</p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {favorites.filter((f) => f.listing).map((f) => (
                <motion.div key={f.id} whileHover={{ y: -3 }} className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm transition-shadow hover:shadow-lg">
                  <div className="aspect-[4/3] bg-gradient-to-br from-brand-soft to-surface-warm">
                    {f.listing!.cover_url && <img src={f.listing!.cover_url} alt={f.listing!.title} className="h-full w-full object-cover" />}
                  </div>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="line-clamp-2 font-display text-base font-bold text-brand-ink">{f.listing!.title}</h3>
                      <span className="shrink-0 rounded-full bg-brand/10 px-2 py-0.5 text-xs font-bold text-brand">{(f.listing!.price_cents / 100).toFixed(2)} €</span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {f.listing!.kind === "service" && f.listing!.status === "published" && f.listing!.moderation_status === "approved" ? (
                        <Link to="/listing/$id" params={{ id: f.listing!.id }} className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-ink hover:bg-brand hover:text-primary-foreground">
                          <Eye className="h-3 w-3" /> Ansehen
                        </Link>
                      ) : (
                        <span className="rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-muted-foreground">Derzeit nicht öffentlich verfügbar</span>
                      )}
                      <button onClick={() => removeFavorite(f.id)} className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/15">
                        <Trash2 className="h-3 w-3" /> Entfernen
                      </button>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "orders" && (
        <div className="mt-6 space-y-6">
          <ServiceOrdersSection orders={serviceOrders} />
          <OrdersTab orders={orders} />
        </div>
      )}
      {tab === "sales" && <SalesTab sales={sales} onUpdated={load} />}
      {tab === "invoices" && <InvoicesTab />}
      {tab === "referrals" && <ReferralsTab />}
      {tab === "vouchers" && (
        <ShopCodes
          creator={
            roles.includes("seller") ||
            roles.includes("founder") ||
            roles.includes("admin") ||
            listings.length > 0
          }
        />
      )}
    </div>
  );

  if (!isAdmin) return content;
  return (
    <>
      <div className="page-shell pb-0 pt-8">
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-border bg-card p-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Admin &amp; Founder</p>
            <h1 className="font-display text-lg font-black text-brand-ink">Betreiber-Ansicht</h1>
          </div>
          <div role="group" aria-label="Ansicht wählen" className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={view === "operator"}
              onClick={() => setView("operator")}
              className={`min-h-10 rounded-full px-4 text-xs font-bold transition ${view === "operator" ? "bg-brand text-primary-foreground" : "border border-border bg-card text-brand-ink hover:border-brand/50"}`}
            >
              Betreiber-Ansicht
            </button>
            <button
              type="button"
              aria-pressed={view === "normal"}
              onClick={() => setView("normal")}
              className={`min-h-10 rounded-full px-4 text-xs font-bold transition ${view === "normal" ? "bg-brand text-primary-foreground" : "border border-border bg-card text-brand-ink hover:border-brand/50"}`}
            >
              Normale Ansicht
            </button>
          </div>
        </section>
      </div>
      {view === "operator" ? (
        <div className="page-shell py-8">
          <Suspense fallback={<div className="text-sm text-muted-foreground">Lade Betreiber-Ansicht …</div>}>
            <OperatorDashboard />
          </Suspense>
        </div>
      ) : (
        content
      )}
    </>
  );
}

function ServiceOrdersSection({ orders: serviceOrders }: { orders: ServiceOrderSummary[] }) {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const asBuyer = serviceOrders.filter((order) => order.buyer_id === userId);
  const asSeller = serviceOrders.filter((order) => order.seller_id === userId);
  const renderList = (items: ServiceOrderSummary[], empty: string) =>
    items.length === 0 ? (
      <p className="mt-3 rounded-2xl border border-dashed border-border bg-surface p-4 text-sm text-muted-foreground">{empty}</p>
    ) : (
      <ul className="mt-3 space-y-2">
        {items.slice(0, 8).map((order) => (
          <li key={order.id}>
            <Link
              to="/auftraege/$id"
              params={{ id: order.id }}
              className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-background p-3 transition-colors hover:border-brand"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-brand-ink">{order.listing_title}</p>
                <p className="text-xs text-muted-foreground">
                  {order.package_name} · {formatEuro(order.price_cents)}
                  {order.due_at ? ` · fällig ${new Date(order.due_at).toLocaleDateString("de-DE")}` : ""}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand-ink">
                {SERVICE_ORDER_STATUS_LABEL[order.status] ?? order.status}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    );

  return (
    <section className="mt-6 rounded-3xl border border-border bg-card p-5 sm:p-6" aria-label="Service-Aufträge">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="inline-flex items-center gap-2 font-display text-xl font-black text-brand-ink">
            <ShoppingBag className="h-5 w-5 text-brand" /> Service-Aufträge
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Briefing, Lieferung, Überarbeitung und Abnahme auf einen Blick.
          </p>
        </div>
        <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand-ink">
          {serviceOrders.length} Aufträge
        </span>
      </div>
      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-black uppercase tracking-wide text-brand">Als Käufer</h3>
          {renderList(asBuyer, "Noch keine Aufträge als Käufer.")}
        </div>
        <div>
          <h3 className="text-sm font-black uppercase tracking-wide text-brand">Als Verkäufer</h3>
          {renderList(asSeller, "Noch keine Aufträge als Verkäufer.")}
        </div>
      </div>
    </section>
  );
}

function AuctionsTab({ selling, bids, now }: { selling: MyAuction[]; bids: MyBid[]; now: Date }) {
  return (
    <section className="mt-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="inline-flex items-center gap-2 font-display text-2xl font-black text-brand-ink"><Gavel className="h-5 w-5 text-brand" /> Auktionen</h2>
          <p className="mt-1 text-sm text-muted-foreground">Deine Auktionen und deine Gebote auf einen Blick.</p>
        </div>
        <Link to="/verkaufen/neu" search={{ edit: undefined }} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-bold text-primary-foreground">
          <Plus className="h-4 w-4" /> Neue Auktion
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-3xl border border-border bg-card p-5 sm:p-6">
          <h3 className="font-display text-lg font-black text-brand-ink">Meine Auktionen</h3>
          {selling.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-border bg-surface p-6 text-center">
              <p className="font-semibold text-brand-ink">Noch keine Auktion angelegt.</p>
              <p className="mt-1 text-sm text-muted-foreground">Lege ein digitales Produkt an und wähle als Verkaufsart „Auktion“.</p>
            </div>
          ) : (
            <ul className="mt-4 space-y-2">
              {selling.map((auction) => {
                const live = auctionPhase(auction.auction_ends_at, now) === "live";
                const status = auction.auction_sold_at
                  ? "Bezahlt"
                  : live
                    ? `Läuft · endet in ${formatTimeLeft(auction.auction_ends_at, now)}`
                    : auction.auction_current_bid_cents
                      ? "Beendet · Gewinner benachrichtigt"
                      : "Beendet · kein Gebot";
                return (
                  <li key={auction.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-sm">
                    <Link to="/listing/$id" params={{ id: auction.id }} className="min-w-0 flex-1 truncate font-semibold text-brand-ink hover:underline">
                      {auction.title}
                    </Link>
                    <span className="shrink-0 text-xs font-bold text-brand">
                      {auction.auction_current_bid_cents ? formatEuro(auction.auction_current_bid_cents) : `ab ${formatEuro(auction.auction_start_cents ?? 0)}`}
                      {" · "}{auction.bid_count} Gebot{auction.bid_count === 1 ? "" : "e"}
                    </span>
                    <span className="w-full shrink-0 rounded-full bg-card px-2.5 py-1 text-center text-xs font-bold text-muted-foreground sm:w-auto">{status}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="rounded-3xl border border-border bg-card p-5 sm:p-6">
          <h3 className="font-display text-lg font-black text-brand-ink">Meine Gebote</h3>
          {bids.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-border bg-surface p-6 text-center">
              <p className="font-semibold text-brand-ink">Noch keine Gebote abgegeben.</p>
              <p className="mt-1 text-sm text-muted-foreground">Besuche eine Auktion und gib dein Höchstgebot ab.</p>
            </div>
          ) : (
            <ul className="mt-4 space-y-2">
              {bids.map((bid) => {
                const live = auctionPhase(bid.auction_ends_at, now) === "live";
                const leading = bid.auction_current_bid_cents === bid.my_amount_cents;
                const status = bid.auction_sold_at
                  ? leading ? "Gewonnen · bezahlt" : "Beendet"
                  : live
                    ? leading ? "Höchstgebot · führt" : "Überboten"
                    : leading ? "Gewonnen · jetzt bezahlen" : "Nicht gewonnen";
                return (
                  <li key={bid.listing_id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-sm">
                    <Link to="/listing/$id" params={{ id: bid.listing_id }} className="min-w-0 flex-1 truncate font-semibold text-brand-ink hover:underline">
                      {bid.title}
                    </Link>
                    <span className="shrink-0 text-xs font-bold text-brand">Dein Gebot: {formatEuro(bid.my_amount_cents)}</span>
                    <span className={`w-full shrink-0 rounded-full px-2.5 py-1 text-center text-xs font-bold sm:w-auto ${leading && !bid.auction_sold_at ? "bg-brand-soft text-brand" : "bg-card text-muted-foreground"}`}>{status}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function formatEuro(cents: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);
}

function formatFileSize(bytes: number | null | undefined) {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(1).replace(".", ",")} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function PurchasedItemCard({
  orderId,
  item,
  reviewed,
  onReviewed,
  onShowReceipt,
}: {
  orderId: string;
  item: MyOrderItem;
  reviewed: boolean;
  onReviewed: (listingId: string) => void;
  onShowReceipt: () => void;
}) {
  const [openFor, setOpenFor] = useState(false);
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [reviewImages, setReviewImages] = useState<File[]>([]);
  const { user } = useAuth();

  async function download(file: MyOrderItemFile) {
    setDownloadingId(file.id);
    try {
      const { url } = await createOrderDownloadUrl({ data: { orderId, fileId: file.id } });
      await downloadFileInBrowser(url, file.file_name);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Download nicht möglich");
    } finally {
      setDownloadingId(null);
    }
  }

  async function copyLicenseKey() {
    if (!item.license_key) return;
    try {
      await navigator.clipboard.writeText(item.license_key);
      setCopiedKey(true);
      toast.success("Lizenzschlüssel kopiert.");
      window.setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      toast.error("Lizenzschlüssel konnte nicht kopiert werden.");
    }
  }

  function addReviewImages(files: File[]) {
    const remaining = MAX_REVIEW_IMAGES - reviewImages.length;
    if (remaining <= 0) {
      toast.error(`Maximal ${MAX_REVIEW_IMAGES} Bilder pro Bewertung.`);
      return;
    }
    const accepted: File[] = [];
    for (const file of files) {
      const error = validateReviewImage(file);
      if (error) {
        toast.error(`${file.name}: ${error}`);
        continue;
      }
      if (accepted.length >= remaining) break;
      accepted.push(file);
    }
    if (accepted.length > 0) setReviewImages((current) => [...current, ...accepted]);
  }

  async function sendReview() {
    if (!user) {
      toast.error("Bitte melde dich erneut an.");
      return;
    }
    setSaving(true);
    try {
      const images: string[] = [];
      for (const file of reviewImages) {
        images.push(await uploadReviewImage(file, user.id));
      }
      await createReview({ orderId, listingId: item.listing_id, sellerId: item.seller_id, rating, body, images });
      toast.success("Danke für deine Bewertung.");
      setOpenFor(false);
      setBody("");
      setRating(5);
      setReviewImages([]);
      onReviewed(item.listing_id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bewertung konnte nicht gesendet werden.");
    } finally {
      setSaving(false);
    }
  }

  const seller = item.seller;
  const sellerName = seller?.display_name || (seller?.handle ? `@${seller.handle}` : "Creator");

  return (
    <div className="grid gap-3 rounded-2xl bg-surface p-3 sm:grid-cols-[5.5rem_minmax(0,1fr)]">
      <Link
        to="/listing/$id"
        params={{ id: item.listing_id }}
        aria-label={`Produkt ansehen: ${item.title}`}
        className="block aspect-square w-20 overflow-hidden rounded-xl bg-brand-soft sm:w-full"
      >
        {item.cover_url ? (
          <img src={item.cover_url} alt={item.title} className="h-full w-full object-cover" />
        ) : (
          <span className="grid h-full w-full place-items-center"><Package className="h-6 w-6 text-brand/70" /></span>
        )}
      </Link>
      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <Link
              to="/listing/$id"
              params={{ id: item.listing_id }}
              className="block truncate font-display text-base font-bold text-brand-ink hover:text-brand"
            >
              {item.title}
            </Link>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <span>von {seller?.handle ? `@${seller.handle}` : sellerName}</span>
              {seller?.is_verified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand">
                  <BadgeCheck className="h-3 w-3" /> Verifiziert
                </span>
              )}
              {seller?.is_pro && (
                <span className="inline-flex items-center gap-1 rounded-full bg-gold/20 px-2 py-0.5 text-xs font-bold text-gold-foreground">
                  <Crown className="h-3 w-3" /> Pro
                </span>
              )}
            </div>
            <p className="mt-1 text-xs font-semibold text-muted-foreground">
              {licenseTypeLabel(item.license_type)}
              {item.qty > 1 ? ` · ${item.qty}×` : ""}
            </p>
          </div>
          <span className="shrink-0 font-display text-base font-black text-brand-ink">
            {item.unit_price_cents === 0 ? "Kostenlos" : formatEuro(item.unit_price_cents * item.qty)}
          </span>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {item.files.map((file) => (
            <button
              key={file.id}
              type="button"
              onClick={() => void download(file)}
              disabled={downloadingId === file.id}
              className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full bg-brand px-4 text-xs font-bold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span className="truncate">{downloadingId === file.id ? "Download startet …" : file.file_name}</span>
              {file.size_bytes ? <span className="shrink-0 font-semibold opacity-80">· {formatFileSize(file.size_bytes)}</span> : null}
            </button>
          ))}
          <button
            type="button"
            onClick={onShowReceipt}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-xs font-bold text-brand-ink hover:border-brand hover:text-brand"
          >
            <Receipt className="h-4 w-4" /> Kaufbeleg
          </button>
          {item.files.length === 0 && (
            <span className="text-xs text-muted-foreground">
              {item.license_key ? "Download folgt – frag den Verkäufer im Chat." : "Kein Download verfügbar – frag den Verkäufer im Chat."}
            </span>
          )}
          {item.license_key && (
            <button
              type="button"
              onClick={() => void copyLicenseKey()}
              title="Lizenzschlüssel kopieren"
              aria-label={`Lizenzschlüssel ${item.license_key} kopieren`}
              className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-brand/35 bg-card px-3.5 text-xs font-bold text-brand-ink transition hover:border-brand"
            >
              <KeyRound className="h-4 w-4 shrink-0 text-brand" />
              <span className="truncate font-mono tracking-wide">{item.license_key}</span>
              {copiedKey ? <Check className="h-4 w-4 shrink-0 text-success" /> : <Copy className="h-4 w-4 shrink-0 text-muted-foreground" />}
            </button>
          )}
          {reviewed ? (
            <span className="inline-flex min-h-11 items-center rounded-full bg-brand-soft px-4 text-xs font-bold text-brand">Bewertet</span>
          ) : !openFor ? (
            <button
              type="button"
              onClick={() => setOpenFor(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-border px-4 text-xs font-bold text-brand-ink hover:border-brand"
            >
              <Star className="h-4 w-4" /> Bewertung abgeben
            </button>
          ) : null}
        </div>

        {openFor && !reviewed && (
          <div className="mt-3 grid gap-2 rounded-2xl border border-border bg-card p-3">
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} Sterne`} className="p-1">
                  <Star className={`h-8 w-8 transition-colors ${n <= rating ? "fill-current text-gold-foreground" : "text-muted-foreground hover:text-gold-foreground"}`} />
                </button>
              ))}
            </div>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Wie war's? (optional)"
              className="min-h-20 rounded-2xl border border-border bg-surface px-4 py-3 text-sm"
            />
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-dashed border-brand/40 bg-surface px-4 text-xs font-bold text-brand hover:bg-brand-soft/40">
                  <ImagePlus className="h-4 w-4" /> Bilder hinzufügen ({reviewImages.length}/{MAX_REVIEW_IMAGES})
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    multiple
                    className="sr-only"
                    onChange={(event) => {
                      addReviewImages(Array.from(event.target.files ?? []));
                      event.target.value = "";
                    }}
                  />
                </label>
                <span className="text-xs text-muted-foreground">JPG, PNG, WebP oder GIF · max. 5 MB pro Bild</span>
              </div>
              {reviewImages.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {reviewImages.map((file, index) => (
                    <span key={`${file.name}-${index}`} className="inline-flex max-w-full items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-xs font-semibold text-brand-ink">
                      <span className="truncate">{file.name}</span>
                      <button
                        type="button"
                        aria-label={`${file.name} entfernen`}
                        onClick={() => setReviewImages((current) => current.filter((_, i) => i !== index))}
                        className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void sendReview()}
                disabled={saving}
                className="min-h-12 flex-1 rounded-2xl bg-brand text-sm font-bold text-primary-foreground disabled:opacity-50"
              >
                {saving ? "Sende …" : "Bewertung senden"}
              </button>
              <button type="button" onClick={() => setOpenFor(false)} className="min-h-12 rounded-2xl border border-border px-5 text-sm font-bold">
                Abbrechen
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function OrdersTab({ orders }: { orders: MyOrder[] }) {
  const { user } = useAuth();
  const [reports, setReports] = useState<OrderReport[]>([]);
  const [disputes, setDisputes] = useState<{
    id: string;
    order_id: string;
    seller_id: string | null;
    conversation_id: string | null;
    reason: string;
    status: string;
    sellerResponded: boolean;
  }[]>([]);
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [reason, setReason] = useState<string>(ORDER_PROBLEM_REASONS[0].value);
  const [note, setNote] = useState("");
  const [lossName, setLossName] = useState("");
  const [saving, setSaving] = useState(false);
  const [decidingDispute, setDecidingDispute] = useState<string | null>(null);
  const [reviewedByOrder, setReviewedByOrder] = useState<Record<string, Set<string>>>({});
  const [receiptOrderId, setReceiptOrderId] = useState<string | null>(null);
  const receiptOrder = orders.find((order) => order.id === receiptOrderId) ?? null;
  const ids = orders.map((o) => o.id);

  function markReviewed(orderId: string, listingId: string) {
    setReviewedByOrder((current) => {
      const next = { ...current };
      const set = new Set(next[orderId] ?? []);
      set.add(listingId);
      next[orderId] = set;
      return next;
    });
  }

  async function reload() {
    if (!ids.length) {
      setReports([]);
      setDisputes([]);
      setReviewedByOrder({});
      return;
    }
    const [reportsResult, disputesResult, reviewsResult] = await Promise.all([
      supabase.from("reports").select("target_id,status,reason").eq("target_type", "order").in("target_id", ids),
      supabase.from("disputes").select("id,order_id,seller_id,conversation_id,reason,status,created_at").in("order_id", ids),
      supabase.from("reviews").select("order_id,listing_id").in("order_id", ids),
    ]);
    if (reportsResult.error || disputesResult.error) {
      toast.error("Bestellstatus und Problemfälle konnten nicht vollständig geladen werden.");
      return;
    }
    if (!reviewsResult.error) {
      const reviewed: Record<string, Set<string>> = {};
      for (const review of reviewsResult.data ?? []) {
        const set = reviewed[review.order_id] ?? new Set<string>();
        set.add(review.listing_id);
        reviewed[review.order_id] = set;
      }
      setReviewedByOrder(reviewed);
    }
    const disputeRows = disputesResult.data ?? [];
    const conversationIds = [...new Set(disputeRows.flatMap((dispute) => dispute.conversation_id ? [dispute.conversation_id] : []))];
    const { data: sellerMessages, error: messagesError } = conversationIds.length
      ? await supabase.from("messages").select("conversation_id,sender_id,created_at").in("conversation_id", conversationIds).neq("sender_id", user?.id ?? "")
      : { data: [], error: null };
    if (messagesError) {
      toast.error("Antworten zu deinen Bestellfällen konnten nicht geladen werden.");
      return;
    }
    setReports((reportsResult.data ?? []) as OrderReport[]);
    setDisputes(disputeRows.map((dispute) => ({
      ...dispute,
      sellerResponded: (sellerMessages ?? []).some((message) =>
        message.conversation_id === dispute.conversation_id
        && message.sender_id === dispute.seller_id
        && message.created_at >= dispute.created_at,
      ),
    })));
  }
  useEffect(() => { reload(); }, [ids.join(",")]);

  async function submit(orderId: string) {
    setSaving(true);
    try {
      const { disputes: opened } = await openOrderDisputes({
        data: { orderId, reason, note, lossName: reason === "not_received" ? lossName : undefined },
      });
      if (opened.length === 0) throw new Error("Es konnte kein Verkäufer-Chat für diese Bestellung geöffnet werden.");
      toast.success("Dein Anliegen wurde zuerst an den Verkäufer gesendet.");
      setOpenFor(null); setNote("");
      await reload();
      await navigate({ to: "/nachrichten", search: { c: opened[0]!.conversationId, offer: undefined } });
    } catch (err) { toast.error(err instanceof Error ? err.message : "Fehler"); }
    finally { setSaving(false); }
  }

  const navigate = useNavigate();
  const ships = orders.flatMap((order) => order.shipments);

  async function decideDispute(disputeId: string, resolved: boolean) {
    if (decidingDispute) return;
    setDecidingDispute(disputeId);
    try {
      await decideOrderDispute({ data: { disputeId, resolved } });
      toast.success(resolved ? "Problem als gelöst markiert." : "Der Fall wurde an CreaHQ / KI eskaliert.");
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Der Bestellfall konnte nicht aktualisiert werden.");
    } finally {
      setDecidingDispute(null);
    }
  }

  return (
    <section className="mt-8">
      {receiptOrder && (
        <OrderReceiptDialog
          order={receiptOrder}
          buyerEmail={user?.email ?? null}
          open={receiptOrderId !== null}
          onOpenChange={(open) => { if (!open) setReceiptOrderId(null); }}
        />
      )}
      <div className="mb-5">
        <h2 className="inline-flex items-center gap-2 font-display text-2xl font-black text-brand-ink">
          <ShoppingBag className="h-5 w-5 text-brand" /> Deine Bestellungen
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">Downloads, Bewertungen und Problemfälle zu deinen Käufen.</p>
      </div>
      {orders.length === 0 ? <div className="rounded-[2rem] border-2 border-dashed border-border bg-card/40 p-10 text-center"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand"><ShoppingBag className="h-6 w-6" /></span><h2 className="mt-3 font-display text-lg font-bold text-brand-ink">Noch keine Bestellungen.</h2><p className="mt-1 text-sm text-muted-foreground">Deine Käufe erscheinen hier.</p></div> : (
        <ul className="space-y-3">
          {orders.map((o) => {
            const sh = ships.find((s) => s.order_id === o.id);
            const rp = reports.find((r) => r.target_id === o.id);
            const orderDisputes = disputes.filter((d) => d.order_id === o.id);
            const hasActiveDispute = orderDisputes.some((d) => d.status === "open" || d.status === "investigating");
            return (
              <li key={o.id} className="rounded-3xl border border-border bg-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div>
                    <div className="font-mono text-xs text-muted-foreground">#{o.id.slice(0, 8)} · {new Date(o.created_at).toLocaleDateString("de-DE")}</div>
                    <div className="font-display text-lg font-black text-brand-ink">{o.total_cents === 0 ? "Kostenlos" : formatEuro(o.total_cents)}</div>
                    {o.shipping_cents > 0 && <div className="text-xs text-muted-foreground">davon {formatEuro(o.shipping_cents)} Versand</div>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-brand/10 px-3 py-1 text-xs font-bold text-brand">{sh ? "Versendet" : (ORDER_STATUS_LABEL[o.status] ?? o.status)}</span>
                    <button
                      type="button"
                      onClick={() => setReceiptOrderId(o.id)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-bold text-brand-ink hover:border-brand hover:text-brand"
                    >
                      <Receipt className="h-3.5 w-3.5" /> Beleg
                    </button>
                  </div>
                </div>
                {o.items.length > 0 && (
                  <div className="mt-3 grid gap-2">
                    {o.items.map((item) => (
                      <PurchasedItemCard
                        key={item.id}
                        orderId={o.id}
                        item={item}
                        reviewed={reviewedByOrder[o.id]?.has(item.listing_id) ?? false}
                        onReviewed={(listingId) => markReviewed(o.id, listingId)}
                        onShowReceipt={() => setReceiptOrderId(o.id)}
                      />
                    ))}
                  </div>
                )}
                {sh ? (
                  <a href={trackingUrl(sh.carrier, sh.tracking_number)} target="_blank" rel="noreferrer" className="mt-3 flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-brand-soft/50 px-4 py-2.5 hover:bg-brand-soft">
                    <span><span className="block text-xs font-bold uppercase tracking-widest text-brand">Sendung verfolgen · {sh.carrier}</span><span className="font-mono text-sm font-bold text-brand-ink">{sh.tracking_number}</span></span>
                    <Truck className="h-5 w-5 text-brand" />
                  </a>
                ) : null}
                <div className="mt-3">
                  {rp && orderDisputes.length === 0 ? (
                    <div className="rounded-2xl border border-border bg-surface px-4 py-2.5 text-sm">Gemeldet: {rp.reason} – {rp.status === "open" ? "Prüfung läuft" : "Erledigt"}</div>
                  ) : null}
                  {orderDisputes.length > 0 && (
                    <div className="mb-3 space-y-2">
                      {orderDisputes.map((dispute) => (
                        <div key={dispute.id} className="rounded-2xl border border-border bg-surface p-3">
                          <p className="whitespace-pre-wrap break-words text-sm font-semibold text-brand-ink">{dispute.reason}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {dispute.status === "open" && !dispute.sellerResponded ? "Warte auf eine Antwort des Verkäufers. Danach kannst du entscheiden, ob das Problem gelöst ist." :
                              dispute.status === "open" ? "Der Verkäufer hat geantwortet – klärt das Anliegen im Chat." :
                              dispute.status === "investigating" ? "An CreaHQ / KI eskaliert – Prüfung läuft." :
                                dispute.status === "resolved_buyer" ? "Von dir als gelöst markiert." :
                                dispute.status === "resolved_seller" ? "Von CreaHQ zugunsten des Verkäufers geschlossen." :
                                dispute.status === "closed" ? "Von CreaHQ geschlossen." :
                                dispute.status === "resolved" ? "Von CreaHQ gelöst." : "Abgeschlossen."}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {dispute.conversation_id && (
                              <Link
                                to="/nachrichten"
                                search={{ c: dispute.conversation_id, offer: undefined }}
                                className="inline-flex min-h-9 items-center rounded-full bg-brand-soft px-3 text-xs font-bold text-brand hover:bg-brand hover:text-primary-foreground"
                              >
                                Verkäufer-Chat öffnen
                              </Link>
                            )}
                            {dispute.status === "open" && dispute.sellerResponded && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void decideDispute(dispute.id, true)}
                                  disabled={decidingDispute === dispute.id}
                                  className="min-h-9 rounded-full border border-success/40 px-3 text-xs font-bold text-success disabled:opacity-50"
                                >
                                  Gelöst
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void decideDispute(dispute.id, false)}
                                  disabled={decidingDispute === dispute.id}
                                  className="min-h-9 rounded-full border border-brand/30 px-3 text-xs font-bold text-brand disabled:opacity-50"
                                >
                                  Nicht gelöst – an CreaHQ
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {!hasActiveDispute && openFor === o.id ? (
                    <div className="grid gap-2 border-t border-border pt-3">
                      <select value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-12 rounded-2xl border border-border bg-surface px-4 text-sm">
                        {ORDER_PROBLEM_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                      </select>
                      <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Was ist passiert? (optional)" className="min-h-20 rounded-2xl border border-border bg-surface px-4 py-3 text-sm" />
                      {reason === "not_received" && (
                        <label className="grid gap-1 rounded-2xl border-2 border-destructive/30 bg-destructive/5 p-3 text-xs text-brand-ink">
                          <span className="font-bold">Verlusterklärung: Ich versichere, dass ich den Artikel nicht erhalten habe. Falsche Angaben führen zur Sperre.</span>
                          <input value={lossName} onChange={(e) => setLossName(e.target.value)} placeholder="Dein voller Name" className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm" />
                        </label>
                      )}
                      <div className="flex gap-2">
                        <button onClick={() => submit(o.id)} disabled={saving} className="min-h-12 flex-1 rounded-2xl bg-brand text-sm font-bold text-primary-foreground disabled:opacity-50">{saving ? "…" : "Meldung senden"}</button>
                        <button onClick={() => setOpenFor(null)} className="min-h-12 rounded-2xl border border-border px-5 text-sm font-bold">Abbrechen</button>
                      </div>
                    </div>
                  ) : !hasActiveDispute ? (
                    <button onClick={() => setOpenFor(o.id)} className="min-h-11 rounded-full border-2 border-border px-4 text-xs font-bold text-brand-ink hover:border-brand hover:text-brand">
                      {orderDisputes.length ? "Neues Problem melden" : "Problem melden"}
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function SalesTab({ sales, onUpdated }: { sales: MySale[]; onUpdated: () => void }) {
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [carrier, setCarrier] = useState("DHL");
  const [tracking, setTracking] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(orderId: string) {
    setSaving(true);
    try {
      await addShipment(orderId, carrier, tracking);
      toast.success("Versandnummer gespeichert");
      setOpenFor(null); setTracking("");
      onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler");
    } finally { setSaving(false); }
  }

  if (sales.length === 0) return (
    <section className="mt-8">
      <div className="mb-5">
        <h2 className="inline-flex items-center gap-2 font-display text-2xl font-black text-brand-ink"><TrendingUp className="h-5 w-5 text-brand" /> Deine Verkäufe</h2>
        <p className="mt-1 text-sm text-muted-foreground">Verkäufe, Gebühren und Auszahlungsstatus auf einen Blick.</p>
      </div>
      <div className="rounded-[2rem] border-2 border-dashed border-border bg-card/40 p-10 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand"><TrendingUp className="h-6 w-6" /></span>
        <h2 className="mt-3 font-display text-lg font-bold text-brand-ink">Noch nichts verkauft.</h2>
        <p className="mt-1 text-sm text-muted-foreground">Sobald jemand bei dir kauft, erscheint der Verkauf hier.</p>
      </div>
    </section>
  );

  const bumpSales = sales.filter((sale) => sale.order_bump_source_listing_id);
  const bumpGrossCents = bumpSales.reduce((sum, sale) => sum + sale.unit_price_cents * sale.qty, 0);
  const bumpCreahqCents = bumpSales.reduce((sum, sale) => {
    const gross = sale.unit_price_cents * sale.qty;
    return sum + (sale.platform_fee_cents ?? calculateOrderBumpSplit(gross).creahqShareCents);
  }, 0);
  const currentMonthStartDate = new Date();
  currentMonthStartDate.setDate(1);
  currentMonthStartDate.setHours(0, 0, 0, 0);
  const salesThisMonth = sales
    .filter((sale) => new Date(sale.created_at).getTime() >= currentMonthStartDate.getTime())
    .reduce((sum, sale) => sum + sale.qty, 0);
  const sums = { held: 0, frozen: 0, released: 0 };
  for (const s of sales) {
    const st = escrowState(s.created_at, s.report?.status === "open").state;
    const fallbackPayout = s.order_bump_source_listing_id
      ? calculateOrderBumpSplit(s.unit_price_cents * s.qty).creatorShareCents
      : sellerPayoutCents(s.unit_price_cents, s.seller_is_pro, "digital") * s.qty;
    sums[st] +=
      (s.payout_cents != null ? s.payout_cents : fallbackPayout) +
      s.shipping_cents +
      s.creator_tip_cents;
  }
  const eur = (c: number) => (c / 100).toFixed(2).replace(".", ",") + " €";

  function exportSalesCsv() {
    const rows = sales.map((sale) => {
      const grossCents = sale.unit_price_cents * sale.qty;
      const fee = feeForSale({
        kind: "digital",
        priceCents: grossCents,
        salesThisMonth,
        isPro: sale.seller_is_pro,
      });
      const bumpSplit = sale.order_bump_source_listing_id ? calculateOrderBumpSplit(grossCents) : null;
      const platformFeeCents = sale.platform_fee_cents ?? (bumpSplit ? bumpSplit.creahqShareCents : fee.feeCents);
      const payoutCents = sale.payout_cents ?? (bumpSplit ? bumpSplit.creatorShareCents : grossCents - platformFeeCents);
      const escrow = escrowState(sale.created_at, sale.report?.status === "open");
      const status = escrow.state === "held"
        ? "In 10-Tage-Treuhand"
        : escrow.state === "frozen"
          ? "Treuhand pausiert"
          : "Auszahlungsbereit";
      const decimal = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
      return [
        new Date(sale.created_at).toLocaleDateString("de-DE"),
        sale.listing_title,
        sale.qty,
        decimal(grossCents + sale.shipping_cents),
        decimal(sale.creator_tip_cents),
        decimal(platformFeeCents),
        decimal(payoutCents + sale.shipping_cents + sale.creator_tip_cents),
        status,
      ];
    });
    const csv = buildCsv(
      ["Datum", "Produkt", "Menge", "Brutto-Erlös", "Trinkgeld-Anteil", "Gebühr", "Dein Anteil", "Status"],
      rows,
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `creahq-einnahmen-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="mt-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="inline-flex items-center gap-2 font-display text-2xl font-black text-brand-ink">
            <TrendingUp className="h-5 w-5 text-brand" /> Deine Verkäufe
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Verkäufe, Gebühren und Auszahlungsstatus auf einen Blick.</p>
        </div>
        <button
          type="button"
          onClick={exportSalesCsv}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-xs font-bold text-brand-ink transition-colors hover:border-brand hover:text-brand"
        >
          <Download className="h-4 w-4" /> Einnahmen als CSV exportieren
        </button>
      </div>
      <div className="mb-4 rounded-2xl border border-border bg-surface px-4 py-3 text-sm text-muted-foreground">
        Die angezeigten Beträge sind dein Anteil nach CreaHQ-Gebühr, so wie sie beim Verkauf festgehalten wurde. Die 10-Tage-Frist ist ein vorgesehenes Auszahlungssystem und nicht mit einer tatsächlichen Auszahlung verbunden, solange Stripe Connect noch nicht eingerichtet ist.
      </div>
      {bumpSales.length > 0 && (
        <div className="mb-4 rounded-3xl border border-brand/25 bg-brand-soft/30 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-black text-brand-ink">Order-Bumps</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Pauschal 20 % CreaHQ-Anteil, 80 % dein Anteil.
              </p>
            </div>
            <span className="rounded-full bg-card px-3 py-1 text-xs font-bold text-brand-ink">
              {bumpSales.length} verkaufte Zusatz-Empfehlung{bumpSales.length === 1 ? "" : "en"}
            </span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-card p-3">
              <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Verkaufserlös</div>
              <strong className="mt-1 block font-display text-xl font-black text-brand-ink">{eur(bumpGrossCents)}</strong>
              <div className="mt-0.5 text-xs text-muted-foreground">CreaHQ-Anteil: {eur(bumpCreahqCents)}</div>
            </div>
            <div className="rounded-2xl bg-card p-3">
              <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Dein Anteil (80 %)</div>
              <strong className="mt-1 block font-display text-xl font-black text-brand">{eur(bumpGrossCents - bumpCreahqCents)}</strong>
            </div>
          </div>
        </div>
      )}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-3xl border border-gold/50 bg-gold/10 p-5"><div className="text-xs font-bold uppercase tracking-widest text-gold-foreground">Vorschau: 10-Tage-Frist</div><div className="mt-1 font-display text-2xl font-black text-brand-ink">{eur(sums.held)}</div></div>
        <div className="rounded-3xl border border-destructive/30 bg-destructive/10 p-5"><div className="text-xs font-bold uppercase tracking-widest text-destructive">Vorschau: offene Meldung</div><div className="mt-1 font-display text-2xl font-black text-destructive">{eur(sums.frozen)}</div></div>
        <div className="rounded-3xl border border-success/30 bg-success/10 p-5"><div className="text-xs font-bold uppercase tracking-widest text-success">Vorschau: Frist abgelaufen</div><div className="mt-1 font-display text-2xl font-black text-brand">{eur(sums.released)}</div></div>
      </div>
      <ul className="space-y-3">
        {sales.map((s) => (
          <li key={s.order_item_id} className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate font-display text-base font-bold text-brand-ink">{s.listing_title}</div>
                {s.order_bump_source_listing_id && (
                  <span className="mt-1 inline-flex rounded-full bg-brand-soft px-2.5 py-1 text-xs font-bold text-brand">
                    Zusatz-Empfehlung zu {s.order_bump_source_title ?? "einem Produkt"}
                  </span>
                )}
                <div className="text-xs text-muted-foreground">{s.qty}× · {(s.unit_price_cents / 100).toFixed(2)} €</div>
                {s.shipping_cents > 0 && <div className="text-xs text-muted-foreground">Versand: {eur(s.shipping_cents)}</div>}
                {(() => {
                  const grossCents = s.unit_price_cents * s.qty;
                  const fee = feeForSale({
                    kind: "digital",
                    priceCents: grossCents,
                    salesThisMonth,
                    isPro: s.seller_is_pro,
                  });
                  const bumpSplit = s.order_bump_source_listing_id
                    ? calculateOrderBumpSplit(grossCents)
                    : null;
                  const platformFeeCents = s.platform_fee_cents ?? (bumpSplit ? bumpSplit.creahqShareCents : fee.feeCents);
                  const payoutCents = s.payout_cents ?? (bumpSplit ? bumpSplit.creatorShareCents : grossCents - platformFeeCents);
                  const escrow = escrowState(s.created_at, s.report?.status === "open");
                  const releaseDate = new Date(new Date(s.created_at).getTime() + 10 * 86_400_000).toLocaleDateString("de-DE");
                  const status = escrow.state === "held"
                    ? { label: "In 10-Tage-Treuhand", detail: `Bis ${releaseDate} · noch ${escrow.daysLeft} Tag${escrow.daysLeft === 1 ? "" : "e"}`, className: "border-gold/50 bg-gold/15 text-gold-foreground" }
                    : escrow.state === "frozen"
                      ? { label: "Treuhand pausiert", detail: "Offene Meldung", className: "border-destructive/40 bg-destructive/10 text-destructive" }
                      : { label: "Auszahlungsbereit", detail: "Treuhandfrist abgelaufen", className: "border-success/40 bg-success/10 text-success" };
                  return (
                    <>
                    <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 border-t border-border/70 pt-3 text-xs sm:grid-cols-4">
                      <div>
                        <div className="mb-1 font-bold uppercase tracking-wide text-muted-foreground">Verkaufspreis</div>
                        <strong className="text-sm text-brand-ink">{eur(grossCents)}</strong>
                      </div>
                      <div>
                        <div className="mb-1 font-bold uppercase tracking-wide text-muted-foreground">CreaHQ Anteil{ s.order_bump_source_listing_id ? " (20 %)" : "" }</div>
                        <strong className="text-sm text-brand-ink">{eur(platformFeeCents)}</strong>
                      </div>
                      <div>
                        <div className="mb-1 font-bold uppercase tracking-wide text-muted-foreground">Deine Auszahlung</div>
                        <strong className="text-sm text-brand">{eur(payoutCents + s.shipping_cents + s.creator_tip_cents)}</strong>
                        {s.creator_tip_cents > 0 && (
                          <div className="mt-1 text-xs text-muted-foreground">inkl. {eur(s.creator_tip_cents)} Trinkgeld</div>
                        )}
                      </div>
                      <div>
                        <div className="mb-1 font-bold uppercase tracking-wide text-muted-foreground">Status</div>
                        <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${status.className}`}>
                          {status.label}
                        </span>
                        <div className="mt-1 text-xs text-muted-foreground">{status.detail}</div>
                      </div>
                    </div>
                    </>
                  );
                })()}
              </div>
              {s.listing_kind !== "service" ? null : s.shipment ? (
                <div className="rounded-2xl bg-success/10 px-4 py-2.5 text-sm">
                  <div className="text-xs font-bold uppercase tracking-widest text-success">Versendet mit {s.shipment.carrier}</div>
                  <div className="font-mono text-sm font-bold text-brand-ink">{s.shipment.tracking_number}</div>
                </div>
              ) : (
                <button
                  onClick={() => setOpenFor(openFor === s.order_id ? null : s.order_id)}
                  className="inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-5 py-3 text-sm font-bold text-primary-foreground brand-glow"
                >
                  <Truck className="h-4 w-4" /> Versandnummer eintragen
                </button>
              )}
            </div>
            {s.listing_kind === "service" && (
              <div className="mt-4 rounded-2xl bg-surface px-4 py-3 text-sm text-brand-ink">
                <div className="mb-1 text-xs font-bold uppercase tracking-widest text-muted-foreground">Lieferadresse</div>
                {s.shipping_address ? (
                  <>
                    {s.shipping_address.name && <div className="font-semibold">{s.shipping_address.name}</div>}
                    <div>{s.shipping_address.line1}</div>
                    {s.shipping_address.line2 && <div>{s.shipping_address.line2}</div>}
                    <div>{[s.shipping_address.postal_code, s.shipping_address.city].filter(Boolean).join(" ")}</div>
                    {s.shipping_address.state && <div>{s.shipping_address.state}</div>}
                    <div>{s.shipping_address.country}</div>
                  </>
                ) : <div className="text-muted-foreground">Lieferadresse wird noch bestätigt.</div>}
              </div>
            )}
            {s.report && (
              <div className="mt-4 rounded-2xl border-2 border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
                <div className="font-bold text-destructive">Käufer meldet: {s.report.reason}</div>
                {s.report.note && <p className="mt-1 text-brand-ink">„{s.report.note}“</p>}
                <p className="mt-1 text-xs text-muted-foreground">
                  {s.report.status === "open" ? "Wird von CreaHQ / KI geprüft – bitte kläre es mit dem Käufer im Chat." : "Fall abgeschlossen."}
                </p>
              </div>
            )}
            {openFor === s.order_id && !s.shipment && (
              <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-[160px_1fr_auto]">
                <select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="min-h-12 rounded-2xl border border-border bg-surface px-4 text-sm">
                  <option>DHL</option><option>Hermes</option><option>DPD</option><option>UPS</option><option>Deutsche Post</option>
                </select>
                <input value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Tracking-Nummer eingeben" className="min-h-12 rounded-2xl border border-border bg-surface px-4 text-sm" />
                <button onClick={() => submit(s.order_id)} disabled={saving || !tracking} className="min-h-12 rounded-2xl bg-brand px-6 text-sm font-bold text-primary-foreground disabled:opacity-50">
                  {saving ? "…" : "Speichern"}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

    </section>
  );
}

function ReferralsTab() {
  const [data, setData] = useState<ReferralOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      setData(await fetchReferralOverview());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Empfehlungen konnten nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  const link = data ? buildReferralLink(typeof window === "undefined" ? "https://creahq.com" : window.location.origin, data.code) : "";

  async function copyLink() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast.success("Einladungs-Link kopiert.");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Link konnte nicht kopiert werden.");
    }
  }

  return (
    <section className="mt-8">
      <div className="mb-5">
        <h2 className="inline-flex items-center gap-2 font-display text-2xl font-black text-brand-ink"><Users className="h-5 w-5 text-brand" /> Freunde einladen</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Du erhältst 1 Gratis-Monat Pro, sobald ein eingeladener Freund Pro kauft oder 10 echte Verkäufe abschließt. Maximal einmal pro Freund.
        </p>
      </div>
      {error && <p role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">{error}</p>}
      {loading && !data ? (
        <div className="h-32 animate-pulse rounded-3xl bg-brand-soft/50" />
      ) : data && (
        <>
          <div className="rounded-3xl border border-border bg-card p-5">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Dein persönlicher Einladungs-Link</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input readOnly value={link} className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 font-mono text-xs text-brand-ink" aria-label="Einladungs-Link" />
              <button type="button" onClick={() => void copyLink()} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-4 text-xs font-bold text-primary-foreground">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Kopiert" : "Kopieren"}
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-surface p-3"><div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Eingeladen</div><div className="mt-1 font-display text-2xl font-black text-brand-ink">{data.invitedCount}</div></div>
              <div className="rounded-2xl bg-surface p-3"><div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Bonus gutgeschrieben</div><div className="mt-1 font-display text-2xl font-black text-brand-ink">{data.rewardedCount}</div></div>
              <div className="rounded-2xl bg-surface p-3"><div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Dein Code</div><div className="mt-1 font-mono text-lg font-black text-brand-ink">{data.code}</div></div>
            </div>
          </div>
          <div className="mt-5">
            <h3 className="font-display text-lg font-black text-brand-ink">Eingeladene Freunde</h3>
            {data.friends.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">Noch niemand eingeladen. Teile deinen Link!</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {data.friends.map((friend) => (
                  <li key={friend.refereeId} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card px-4 py-3">
                    <div>
                      <div className="font-semibold text-brand-ink">{friend.name}</div>
                      {friend.handle && <div className="text-xs text-muted-foreground">@{friend.handle}</div>}
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${friend.rewardGranted ? "bg-gold/20 text-gold-foreground" : "bg-brand-soft text-brand"}`}>
                      {friend.statusLabel}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function InvoicesTab() {
  const [data, setData] = useState<MyInvoicesData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchMyInvoices()
      .then((result) => { if (active) setData(result); })
      .catch((err: unknown) => { if (active) setError(err instanceof Error ? err.message : "Rechnungen konnten nicht geladen werden."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function printHtml(html: string) {
    const win = window.open("", "_blank", "width=860,height=920");
    if (!win) { toast.error("Bitte erlaube Pop-ups zum Drucken."); return; }
    win.opener = null;
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    window.setTimeout(() => win.print(), 150);
  }

  const monthLabel = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("de-DE", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <section className="mt-8">
      <div className="mb-5">
        <h2 className="inline-flex items-center gap-2 font-display text-2xl font-black text-brand-ink"><FileText className="h-5 w-5 text-brand" /> Rechnungen</h2>
        <p className="mt-1 text-sm text-muted-foreground">Monats-Provisionsrechnungen und Kopien deiner Kaufbelege. Alles on-the-fly, ohne gespeicherte PDF-Dateien.</p>
      </div>
      {error && <p role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">{error}</p>}
      {loading ? (
        <div className="h-32 animate-pulse rounded-3xl bg-brand-soft/50" />
      ) : data && (
        <div className="space-y-6">
          <div>
            <h3 className="font-display text-lg font-black text-brand-ink">Monats-Provisionsrechnungen</h3>
            {data.monthly.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">Noch keine Provisionen abgerechnet.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {data.monthly.map((invoice) => (
                  <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
                    <div>
                      <div className="font-mono text-xs font-bold text-brand">{invoice.invoiceNumber}</div>
                      <div className="font-semibold text-brand-ink">{monthLabel(invoice.year, invoice.month)}</div>
                      <div className="text-xs text-muted-foreground">Provision {formatEuro(invoice.commissionCents)} · Pro-Abo {formatEuro(invoice.proSubscriptionCents)}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <strong className="font-display text-lg font-black text-brand-ink">{formatEuro(invoice.totalCents)}</strong>
                      <button
                        type="button"
                        onClick={() => printHtml(buildMonthlyInvoiceHtml({
                          invoiceNumber: invoice.invoiceNumber,
                          year: invoice.year,
                          month: invoice.month,
                          sellerName: data.sellerName,
                          sellerAddress: data.sellerAddress,
                          commissionCents: invoice.commissionCents,
                          tipFeeCents: invoice.tipFeeCents,
                          protectionCents: 0,
                          proSubscriptionCents: invoice.proSubscriptionCents,
                          totalCents: invoice.totalCents,
                          platformTaxMode: data.platformTaxMode,
                        }))}
                        className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border px-4 text-xs font-bold text-brand-ink hover:border-brand hover:text-brand"
                      >
                        <Download className="h-4 w-4" /> Drucken / PDF
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="font-display text-lg font-black text-brand-ink">Kaufbelege (Kopie für Verkäufer)</h3>
            {data.receipts.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">Noch keine Verkäufe.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {data.receipts.map((receipt) => (
                  <li key={receipt.order.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
                    <div>
                      <div className="font-mono text-xs font-bold text-brand">{receipt.order.invoice_number ?? `Bestellung #${receipt.order.id.slice(0, 8)}`}</div>
                      <div className="text-sm font-semibold text-brand-ink">{new Date(receipt.order.created_at).toLocaleDateString("de-DE")}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <strong className="font-display text-lg font-black text-brand-ink">{formatEuro(receipt.order.total_cents)}</strong>
                      <button
                        type="button"
                        onClick={() => printHtml(buildReceiptHtml(receipt.order, null, {
                          platformTaxMode: receipt.platformTaxMode,
                          sellerName: receipt.sellerName,
                          sellerAddress: receipt.sellerAddress,
                          sellerIsBusiness: true,
                        }))}
                        className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border px-4 text-xs font-bold text-brand-ink hover:border-brand hover:text-brand"
                      >
                        <Download className="h-4 w-4" /> Drucken / PDF
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

type StatTone = "brand" | "emerald" | "amber" | "sky" | "violet" | "rose";

function StatCard({ icon, label, value, hint, tone = "brand" }: { icon: React.ReactNode; label: string; value: string; hint?: string; tone?: StatTone }) {
  const tones: Record<StatTone, string> = {
    brand: "bg-brand-soft text-brand",
    emerald: "bg-success/15 text-success",
    amber: "bg-gold/20 text-gold-foreground",
    sky: "bg-sky-500/10 text-sky-600",
    violet: "bg-violet-500/10 text-violet-600",
    rose: "bg-rose-500/10 text-rose-600",
  };
  return (
    <div className="rounded-3xl border border-border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${tones[tone]}`}>{icon}</span>
      <div className="mt-4 text-xs font-bold uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-3xl font-black tracking-tight text-brand-ink">{value}</div>
      {hint && <div className="mt-1 text-xs font-medium text-muted-foreground">{hint}</div>}
    </div>
  );
}

function AnalyticsStat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-2xl font-black text-brand-ink">{typeof value === "number" ? value.toLocaleString("de-DE") : value}</div>
    </div>
  );
}

function TabBtn({ label, active, onClick, icon }: { label: ReactNode; active: boolean; onClick: () => void; icon?: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-11 shrink-0 snap-start items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-bold transition-all ${active ? "bg-brand text-primary-foreground shadow-md shadow-brand/20" : "text-brand-ink hover:bg-brand-soft"}`}
    >
      {icon}
      {label}
    </button>
  );
}

function EmptyListings() {
  return (
    <div className="rounded-[2rem] border-2 border-dashed border-brand/30 bg-card/40 p-10 text-center">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand"><Package className="h-6 w-6" /></span>
      <h2 className="mt-3 font-display text-lg font-bold text-brand-ink">Noch nix online.</h2>
      <p className="mt-1 text-sm text-muted-foreground">Klick "Neues Listing" und leg los.</p>
    </div>
  );
}

function listingStatus(l: MyListing): { label: string; className: string } {
  if (l.kind !== "digital") return { label: "Nicht verfügbar · nur digitale Produkte", className: "bg-muted text-muted-foreground" };
  if (l.status === "published" && l.moderation_status === "pending") return { label: "Wird geprüft", className: "bg-sky-500/10 text-sky-700" };
  if (l.status === "published" && l.moderation_status === "rejected") return { label: "Nicht freigegeben", className: "bg-destructive/10 text-destructive" };
  if (l.status === "published" && l.publish_at && new Date(l.publish_at) > new Date()) return { label: "Geplant", className: "bg-sky-500/10 text-sky-700" };
  if (l.status === "published" && l.paused_until && new Date(l.paused_until) > new Date()) return { label: "Pausiert", className: "bg-gold/20 text-gold-foreground" };
  if (l.status === "published") return { label: "Aktiv", className: "bg-success/15 text-success" };
  if (l.status === "draft") return { label: "Nicht öffentlich", className: "bg-gold/20 text-gold-foreground" };
  return { label: l.status, className: "bg-muted text-muted-foreground" };
}



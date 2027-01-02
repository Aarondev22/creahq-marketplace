import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { applyProSpotlight, isProActive } from "@/lib/shopTheme";
import { shippingTotalCents } from "@/lib/shipping";
import { mixSpotlight } from "@/lib/spotlight";
import { getProductCategory } from "@/lib/categories";
import { paginateListings } from "@/lib/listing-pagination";
import { buildFileBadge } from "@/lib/file-badge";
import { selectRelated } from "@/lib/related-rules";
import { compareByPopularity, rankSearchItems, SEARCH_POPULAR_FALLBACK, SEARCH_POPULAR_LIMIT, SEARCH_RESULT_LIMIT } from "@/lib/search-rules";
import { applyBoostPriority } from "@/lib/boost-rules";
import {
  isListingLive,
  isListingPreviewOnly,
  minimizeScheduledPreviewListing,
  minimizeScheduledPreviewSeller,
} from "@/lib/scheduled-publish-rules";

function serverPublic() {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(process.env["SUPABASE_URL"]!, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
      headers.set("apikey", key);
      return fetch(input, { ...init, headers });
    } },
  });
}

async function fetchPublicShopImprint(supa: ReturnType<typeof serverPublic>, profileId: string) {
  const { data, error } = await supa
    .from("profiles")
    .select("shop_imprint")
    .eq("id", profileId)
    .maybeSingle();
  if (error) {
    console.warn("Shop legal details are unavailable.", error);
    return null;
  }
  return data?.shop_imprint ?? null;
}

const DETAIL_OPTIONAL_COLUMN_RE = /price_model|billing_interval|sale_type|auction_|has_commercial_license|commercial_price_cents|license_standard_text|license_commercial_text|order_bump_listing_id|generates_license_key|compatibility|pause_reason|paused_until|publish_at|boosted_until|boosted_at/;

function isMissingListingDetailColumn(error: { code?: string; message?: string }) {
  const message = (error.message ?? "").toLowerCase();
  return (error.code === "42703" || error.code === "PGRST204") && DETAIL_OPTIONAL_COLUMN_RE.test(message);
}

export const fetchShippingEstimate = createServerFn({ method: "GET" })
  .inputValidator((d: { items: { listing_id: string; qty: number }[] }) => ({
    items: (Array.isArray(d?.items) ? d.items : [])
      .slice(0, 50)
      .map((item) => ({
        listing_id: String(item.listing_id),
        qty: Math.min(Math.max(Number(item.qty) || 1, 1), 99),
      })),
  }))
  .handler(async ({ data }) => {
    if (!data.items.length) return { shippingCents: 0 };
    const listingIds = [...new Set(data.items.map((item) => item.listing_id))];
    const { data: listings, error } = await serverPublic()
      .from("listings")
      .select("id,status,kind,shipping_mode,shipping_price_cents,publish_at")
      .in("id", listingIds);
    if (error) throw new Error("Versandkosten konnten nicht berechnet werden.");

    const listingById = new Map((listings ?? []).map((listing) => [listing.id, listing]));
    const lines = data.items.map((item) => {
      const listing = listingById.get(item.listing_id);
      if (!listing || listing.status !== "published" || !isListingLive(listing.publish_at ?? null, new Date())) {
        throw new Error("Mindestens ein Produkt ist nicht mehr verfügbar.");
      }
      if (listing.kind !== "service") {
        throw new Error("CreaHQ unterstützt nur Service-Angebote.");
      }
      return {
        qty: item.qty,
        kind: listing.kind,
        shipping_mode: listing.shipping_mode,
        shipping_price_cents: listing.shipping_price_cents,
      };
    });
    return { shippingCents: shippingTotalCents(lines) };
  });

export type ListingCard = {
  id: string;
  title: string;
  price_cents: number;
  currency: string;
  cover_url: string | null;
  category: string | null;
  kind: "digital" | "service";
  seller_id: string;
  created_at: string;
  price_model?: "fixed" | "pwyw";
  billing_interval?: "one_time" | "monthly";
  sale_type?: "fixed" | "auction";
  auction_ends_at?: string | null;
  boosted_until?: string | null;
  boosted_at?: string | null;
  boosted?: boolean;
  spotlight?: boolean;
  download_count?: number;
  favorites_count?: number | null;
  file_badge?: string | null;
};

const SAFE_COLS = "id,title,price_cents,currency,cover_url,category,kind,seller_id,created_at,price_model,billing_interval,sale_type,boosted_until,boosted_at";

type PaidOrderItem = {
  listing_id: string;
  seller_id: string;
  qty: number;
  order_id: string;
};

async function fetchPaidOrderItems(options: { since?: string; sellerIds?: string[] } = {}): Promise<PaidOrderItem[]> {
  if (options.sellerIds && options.sellerIds.length === 0) return [];
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const items: PaidOrderItem[] = [];

  for (let from = 0; ; from += 1000) {
    let query = supabaseAdmin
      .from("order_items")
      .select("listing_id,seller_id,qty,order_id")
      .order("created_at", { ascending: false });
    if (options.since) query = query.gte("created_at", options.since);
    if (options.sellerIds) query = query.in("seller_id", options.sellerIds);
    const { data, error } = await query.range(from, from + 999);
    if (error) throw new Error("Verkaufsdaten konnten nicht geladen werden.");
    items.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }

  const orderIds = [...new Set(items.map((item) => item.order_id))];
  const paidOrderIds = new Set<string>();
  for (let from = 0; from < orderIds.length; from += 500) {
    const batch = orderIds.slice(from, from + 500);
    const { data: orders, error } = await supabaseAdmin
      .from("orders")
      .select("id")
      .in("id", batch)
      .in("status", ["paid", "fulfilled"]);
    if (error) throw new Error("Bestellstatus konnte nicht geprüft werden.");
    for (const order of orders ?? []) paidOrderIds.add(order.id);
  }

  return items.filter((item) => paidOrderIds.has(item.order_id));
}

async function attachDownloadCounts(listings: ListingCard[]): Promise<ListingCard[]> {
  if (listings.length === 0) return listings;
  const ids = [...new Set(listings.map((listing) => listing.id))];
  const counts = new Map<string, number>();
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    for (let index = 0; index < ids.length; index += 200) {
      const batch = ids.slice(index, index + 200);
      const { data, error } = await supabaseAdmin
        .from("order_items")
        .select("listing_id,qty,orders!inner(status)")
        .in("listing_id", batch)
        .in("orders.status", ["paid", "fulfilled"]);
      if (error) {
        console.warn("Download counts unavailable.", error);
        return listings;
      }
      for (const row of data ?? []) {
        const qty = Math.max(1, Number((row as { qty?: number }).qty) || 1);
        counts.set(row.listing_id, (counts.get(row.listing_id) ?? 0) + qty);
      }
    }
  } catch (error) {
    console.warn("Download counts unavailable.", error);
    return listings;
  }
  const badges = new Map<string, string | null>();
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const grouped = new Map<string, { name: string; size: number | null }[]>();
    for (let index = 0; index < ids.length; index += 200) {
      const batch = ids.slice(index, index + 200);
      const { data, error } = await supabaseAdmin
        .from("listing_files")
        .select("listing_id,file_name,size_bytes")
        .in("listing_id", batch);
      if (error) {
        console.warn("Listing file badges unavailable.", error);
        break;
      }
      for (const row of data ?? []) {
        const files = grouped.get(row.listing_id) ?? [];
        files.push({ name: row.file_name, size: row.size_bytes ?? null });
        grouped.set(row.listing_id, files);
      }
    }
    for (const [listingId, files] of grouped) badges.set(listingId, buildFileBadge(files));
  } catch (error) {
    console.warn("Listing file badges unavailable.", error);
  }

  return listings.map((listing) => ({
    ...listing,
    download_count: counts.get(listing.id) ?? 0,
    file_badge: badges.get(listing.id) ?? listing.file_badge ?? null,
  }));
}

const SLIDE_ROTATION_MS = 30 * 60 * 1000;

/** Zeitblock von 30 Minuten: gleiche Reihenfolge im Block, Wechsel zur halben Stunde. */
function halfHourSeed(now = Date.now()) {
  return Math.floor(now / SLIDE_ROTATION_MS);
}

/** Deterministischer Zufallsgenerator für die 30-Minuten-Rotation. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function balanceListingRail(listings: ListingCard[], limit: number): ListingCard[] {
  const unique = [...new Map(listings.map((listing) => [listing.id, listing])).values()];
  const blockSeed = halfHourSeed();
  const ordered = [...unique].sort((a, b) => {
    const ah = [...`${a.id}:${blockSeed}`].reduce((sum, char) => sum + char.charCodeAt(0), 0);
    const bh = [...`${b.id}:${blockSeed}`].reduce((sum, char) => sum + char.charCodeAt(0), 0);
    return ah - bh;
  });
  const result: ListingCard[] = [];
  const sellerUsed = new Set<string>();
  const categoryUsed = new Set<string>();
  for (const listing of ordered) {
    if (result.length >= limit) break;
    const sellerKey = listing.seller_id || "unknown-seller";
    const categoryKey = listing.category || "uncategorized";
    if (!sellerUsed.has(sellerKey) || !categoryUsed.has(categoryKey)) {
      result.push(listing);
      sellerUsed.add(sellerKey);
      categoryUsed.add(categoryKey);
    }
  }
  for (const listing of ordered) {
    if (result.length >= limit) break;
    if (!result.some((item) => item.id === listing.id)) result.push(listing);
  }
  return result.slice(0, limit);
}

export const fetchTopWeek = createServerFn({ method: "GET" }).handler(async (): Promise<ListingCard[]> => {
    const supa = serverPublic();
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const sales = await fetchPaidOrderItems({ since });
  const counts = new Map<string, number>();
  for (const sale of sales) {
    counts.set(sale.listing_id, (counts.get(sale.listing_id) ?? 0) + sale.qty);
  }
  const topIds = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  if (topIds.length) {
    const { data, error } = await supa
      .from("listings")
      .select(SAFE_COLS)
      .in("id", topIds)
      .eq("status", "published")
      .eq("moderation_status", "approved")
      .eq("kind", "service");
    if (error) throw new Error("Beliebte Produkte konnten nicht geladen werden.");
    const byId = new Map((data ?? []).map((listing) => [listing.id, listing as ListingCard]));
    const popular = topIds.map((id) => byId.get(id)).filter((listing): listing is ListingCard => Boolean(listing));
    if (popular.length >= 10) return attachDownloadCounts(balanceListingRail(popular, 10));
    const excluded = popular.map((listing) => listing.id);
    const { data: fallback, error: fallbackError } = await supa
      .from("listings")
      .select(SAFE_COLS)
      .eq("status", "published")
      .eq("moderation_status", "approved")
      .eq("kind", "service")
      .order("created_at", { ascending: false })
      .limit(100);
    if (fallbackError) throw new Error("Weitere Produkte konnten nicht geladen werden.");
    const extras = (fallback ?? []).filter((listing) => !excluded.includes(listing.id)) as ListingCard[];
    return attachDownloadCounts(balanceListingRail([...popular, ...extras], 10));
  }

  const { data, error } = await supa
    .from("listings")
    .select(SAFE_COLS)
    .eq("status", "published")
    .eq("moderation_status", "approved")
    .eq("kind", "service")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error("Beliebte Produkte konnten nicht geladen werden.");
  return attachDownloadCounts(balanceListingRail((data ?? []) as ListingCard[], 10));
});

export const fetchFresh = createServerFn({ method: "GET" }).handler(async (): Promise<ListingCard[]> => {
    const supa = serverPublic();
  const { data, error } = await supa
    .from("listings")
    .select(SAFE_COLS)
    .eq("status", "published")
    .eq("moderation_status", "approved")
    .eq("kind", "service")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error("Neue Produkte konnten nicht geladen werden.");
  return attachDownloadCounts((data ?? []) as ListingCard[]);
});

export const fetchProSpotlight = createServerFn({ method: "GET" }).handler(async (): Promise<ListingCard[]> => {
    const supabaseAdmin = serverPublic();
  const { data: pros, error: profilesError } = await supabaseAdmin
    .from("profiles")
    .select("id,is_pro,pro_expires_at")
    .eq("is_pro", true)
    .order("id")
    .limit(1000);
  if (profilesError) throw new Error("Pro-Creator konnten nicht geladen werden.");
  const proIds = (pros ?? [])
    .filter((profile) => isProActive(profile.is_pro, profile.pro_expires_at))
    .map((profile) => profile.id);
  if (proIds.length === 0) return [];
  const { data, error } = await supabaseAdmin
    .from("listings")
    .select(SAFE_COLS)
    .in("seller_id", proIds)
    .eq("status", "published")
    .eq("moderation_status", "approved")
    .eq("kind", "service")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error("Pro-Spotlight-Produkte konnten nicht geladen werden.");
  const rng = seededRandom(halfHourSeed());
  return attachDownloadCounts(mixSpotlight((data ?? []) as ListingCard[], rng));
});

export const fetchHiddenGems = createServerFn({ method: "GET" }).handler(async (): Promise<ListingCard[]> => {
    const supa = serverPublic();
  const { data: candidates, error: listingsError } = await supa
    .from("listings")
    .select(SAFE_COLS)
    .eq("status", "published")
    .eq("moderation_status", "approved")
    .eq("kind", "service")
    .order("created_at", { ascending: false })
    .limit(100);
  if (listingsError) throw new Error("Neue Produkte konnten nicht geladen werden.");
  if (!candidates?.length) return [];
  const listings = candidates as ListingCard[];
  const sellerIds = [...new Set(listings.map((listing) => listing.seller_id))];
  const sales = await fetchPaidOrderItems({ sellerIds });
  const salesBySeller = new Map<string, number>();
  for (const sale of sales) {
    salesBySeller.set(sale.seller_id, (salesBySeller.get(sale.seller_id) ?? 0) + sale.qty);
  }
  const gems = listings.filter((listing) => (salesBySeller.get(listing.seller_id) ?? 0) <= 3);
  const rng = seededRandom(halfHourSeed());
  for (let i = gems.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [gems[i], gems[j]] = [gems[j]!, gems[i]!];
  }
  return attachDownloadCounts(balanceListingRail(gems, 100));
});

export const fetchDiscoverListings = createServerFn({ method: "GET" })
  .inputValidator((d: { slug: string }) => ({ slug: String(d?.slug ?? "").slice(0, 64) }))
  .handler(async ({ data: input }): Promise<ListingCard[]> => {
        const slug = input.slug;

    if (slug === "top-10") {
      const supa = serverPublic();
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const sales = await fetchPaidOrderItems({ since });
      const counts = new Map<string, number>();
      for (const sale of sales) counts.set(sale.listing_id, (counts.get(sale.listing_id) ?? 0) + sale.qty);
      const topIds = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 100).map(([id]) => id);
      let popular: ListingCard[] = [];
      if (topIds.length) {
        const { data: rows, error } = await supa
          .from("listings")
          .select(SAFE_COLS)
          .in("id", topIds)
          .eq("status", "published")
          .eq("moderation_status", "approved")
          .eq("kind", "service");
        if (error) throw new Error("Beliebte Produkte konnten nicht geladen werden.");
        const byId = new Map((rows ?? []).map((row) => [row.id, row as ListingCard]));
        popular = topIds.map((id) => byId.get(id)).filter((row): row is ListingCard => Boolean(row));
      }
      if (popular.length >= 100) return attachDownloadCounts(balanceListingRail(popular, 100));
      const { data: newest, error } = await supa
        .from("listings")
        .select(SAFE_COLS)
        .eq("status", "published")
        .eq("moderation_status", "approved")
        .eq("kind", "service")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw new Error("Produkte konnten nicht geladen werden.");
      const excluded = new Set(popular.map((listing) => listing.id));
      const extras = ((newest ?? []) as ListingCard[]).filter((listing) => !excluded.has(listing.id));
      return attachDownloadCounts(balanceListingRail([...popular, ...extras], 100));
    }

    if (slug === "pro-spotlight") {
      const publicClient = serverPublic();
      const { data: profiles, error: profilesError } = await publicClient
        .from("profiles")
        .select("id,is_pro,pro_expires_at")
        .eq("is_pro", true)
        .order("id")
        .limit(1000);
      if (profilesError) throw new Error("Pro-Creator konnten nicht geladen werden.");
      const proIds = (profiles ?? [])
        .filter((profile) => isProActive(profile.is_pro, profile.pro_expires_at))
        .map((profile) => profile.id);
      if (!proIds.length) return [];

      const { data: rows, error } = await publicClient
        .from("listings")
        .select(SAFE_COLS)
        .in("seller_id", proIds)
        .eq("status", "published")
        .eq("moderation_status", "approved")
        .eq("kind", "service")
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw new Error("Pro-Spotlight-Produkte konnten nicht geladen werden.");
      const listings = (rows ?? []) as ListingCard[];

      const bySeller = new Map<string, ListingCard[]>();
      for (const listing of listings) {
        const creatorListings = bySeller.get(listing.seller_id) ?? [];
        creatorListings.push(listing);
        bySeller.set(listing.seller_id, creatorListings);
      }
      const rotation = Math.floor(Date.now() / (3 * 60 * 60 * 1000));
      const start = rotation % proIds.length;
      const orderedCreators = [...proIds.slice(start), ...proIds.slice(0, start)].filter((id) => bySeller.has(id));
      const rotated: ListingCard[] = [];
      while (orderedCreators.some((id) => (bySeller.get(id)?.length ?? 0) > 0)) {
        for (const id of orderedCreators) {
          const listing = bySeller.get(id)?.shift();
          if (listing) rotated.push(listing);
        }
      }
      return attachDownloadCounts(balanceListingRail(rotated, 100));
    }

    if (slug === "perlen") {
      const { data: page, error } = await serverPublic()
        .from("listings")
        .select(SAFE_COLS)
        .eq("status", "published")
        .eq("moderation_status", "approved")
        .eq("kind", "service")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw new Error("Produkte konnten nicht geladen werden.");
      const listings = (page ?? []) as ListingCard[];
      if (!listings.length) return [];
      const sellerIds = [...new Set(listings.map((listing) => listing.seller_id))];
      const sales = await fetchPaidOrderItems({ sellerIds });
      const salesBySeller = new Map<string, number>();
      for (const sale of sales) salesBySeller.set(sale.seller_id, (salesBySeller.get(sale.seller_id) ?? 0) + sale.qty);
      const gems = listings.filter((listing) => (salesBySeller.get(listing.seller_id) ?? 0) <= 3);
      for (let i = gems.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [gems[i], gems[j]] = [gems[j]!, gems[i]!];
      }
      return attachDownloadCounts(balanceListingRail(gems, 100));
    }

    const { data, error } = await serverPublic()
      .from("listings")
      .select(SAFE_COLS)
      .eq("status", "published")
      .eq("moderation_status", "approved")
      .eq("kind", "service")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error("Kategorie-Produkte konnten nicht geladen werden.");
    const listings = (data ?? []) as ListingCard[];
    if (slug === "frisch") return attachDownloadCounts(balanceListingRail(listings, 100));

    const category = getProductCategory(slug);
    if (category) {
      const aliases = new Set([category.label, ...category.aliases].map(norm));
      const categoryListings = balanceListingRail(
        listings.filter((listing) => {
          const value = norm(listing.category ?? "");
          return [...aliases].some((alias) => value.includes(alias));
        }),
        100,
      );
      return attachDownloadCounts(applyBoostPriority(categoryListings, new Date()));
    }

    const categoryName = slug.replace(/-/g, " ");
    const normalizedSlug = norm(categoryName);
    const fallbackListings = listings.filter((listing) => norm(listing.category ?? "").includes(normalizedSlug));
    return attachDownloadCounts(applyBoostPriority(fallbackListings, new Date()));
  });

export type SearchInput = {
  q?: string;
  kind?: "digital" | "service" | "";
  category?: string;
  min?: number;
  max?: number;
  sort?: "new" | "popular" | "price_asc" | "price_desc";
  limit?: number;
  offset?: number;
};

export type ListingSearchResult = {
  items: ListingCard[];
  hasMore: boolean;
};

let searchVocabularyCache: { expiresAt: number; terms: { label: string; count: number }[] } | null = null;
let searchVocabularyLoad: Promise<{ label: string; count: number }[]> | null = null;

export const fetchSearchSuggestions = createServerFn({ method: "GET" })
  .inputValidator((d: { prefix?: string }) => ({
    prefix: String(d?.prefix ?? "").trim().slice(0, 40),
  }))
  .handler(async ({ data }) => {
    const now = Date.now();
    let terms = searchVocabularyCache && searchVocabularyCache.expiresAt > now
      ? searchVocabularyCache.terms
      : null;

    if (!terms) {
      if (!searchVocabularyLoad) {
        searchVocabularyLoad = (async () => {
          const supa = serverPublic();
          const counts = new Map<string, { label: string; count: number }>();
          for (let from = 0; ; from += 1000) {
            const { data: listings, error } = await supa
              .from("listings")
              .select("title,category,tags")
              .eq("status", "published")
              .eq("moderation_status", "approved")
              .eq("kind", "service")
              .range(from, from + 999);
            if (error) throw new Error("Suchvorschläge konnten nicht geladen werden.");

            for (const listing of listings ?? []) {
              const candidates = [
                listing.category,
                ...(listing.tags ?? []),
                ...(listing.title.match(/[\p{L}\p{N}]+/gu) ?? []),
              ].filter((value): value is string => Boolean(value?.trim()));
              const seenForListing = new Set<string>();
              for (const candidate of candidates) {
                const label = candidate.trim().replace(/\s+/g, " ");
                const key = norm(label);
                if (!key || seenForListing.has(key)) continue;
                seenForListing.add(key);
                const previous = counts.get(key);
                counts.set(key, { label: previous?.label ?? label, count: (previous?.count ?? 0) + 1 });
              }
            }

            if (!listings || listings.length < 1000) break;
          }

          return [...counts.values()].sort(
            (a, b) => b.count - a.count || a.label.localeCompare(b.label, "de"),
          );
        })().finally(() => {
          searchVocabularyLoad = null;
        });
      }

      terms = await searchVocabularyLoad;
      searchVocabularyCache = { expiresAt: now + 10 * 60 * 1000, terms };
    }

    const prefix = norm(data.prefix);
    return terms
      .filter((term) => !prefix || norm(term.label).startsWith(prefix))
      .slice(0, 8)
      .map((term) => term.label);
  });

export const searchListings = createServerFn({ method: "GET" })
  .inputValidator((d: SearchInput) => ({
    q: String(d?.q ?? "").trim().slice(0, 120),
    kind: (d?.kind === "digital" || d?.kind === "service" ? d.kind : "") as "digital" | "service" | "",
    category: String(d?.category ?? "").slice(0, 80),
    min: Number.isFinite(Number(d?.min)) ? Math.max(0, Number(d?.min)) : 0,
    max: Number.isFinite(Number(d?.max)) && Number(d?.max) > 0 ? Number(d?.max) : 0,
    sort: (d?.sort === "price_asc" || d?.sort === "price_desc" || d?.sort === "popular" ? d.sort : "new") as "new" | "popular" | "price_asc" | "price_desc",
    limit: Number.isFinite(Number(d?.limit)) ? Math.min(Math.max(Math.trunc(Number(d.limit)), 1), 100) : 48,
    offset: Number.isFinite(Number(d?.offset)) ? Math.min(Math.max(Math.trunc(Number(d.offset)), 0), 1000000) : 0,
  }))
  .handler(async ({ data }): Promise<ListingSearchResult> => {
        const supa = serverPublic();
    let query = supa.from("listings").select(SAFE_COLS + ",description,tags,favorites_count")
      .eq("status", "published")
      .eq("moderation_status", "approved")
      .eq("kind", "service");
    if (data.category) {
      const category = getProductCategory(data.category);
      if (category) {
        const values = [category.label, ...category.aliases];
        query = query.in("category", values);
      } else {
        query = query.eq("category", data.category);
      }
    }
    if (data.min > 0) query = query.gte("price_cents", Math.round(data.min * 100));
    if (data.max > 0) query = query.lte("price_cents", Math.round(data.max * 100));

    if (data.sort === "price_asc") query = query.order("price_cents", { ascending: true }).order("id", { ascending: true });
    else if (data.sort === "price_desc") query = query.order("price_cents", { ascending: false }).order("id", { ascending: true });
    else if (data.sort === "popular") query = query.order("favorites_count", { ascending: false }).order("created_at", { ascending: false }).order("id", { ascending: true });
    else query = query.order("created_at", { ascending: false }).order("id", { ascending: true });

    const { data: rows, error } = data.q
      ? await query.limit(500)
      : await query.range(data.offset, data.offset + data.limit);
    if (error) {
      console.error("searchListings query failed.", error);
      throw new Error("Produkte konnten nicht geladen werden.");
    }
    let list = (rows ?? []) as unknown as (ListingCard & { description: string | null; tags: string[] | null; favorites_count?: number | null })[];
    let hasMore = false;
    if (data.q) {
      // Schreibweisen-tolerant: "tshirt" findet "T-Shirt", "t shirt", Kategorie, Tags …
      const words = data.q.split(/\s+/).map(norm).filter(Boolean);
      const scored = list
        .map((l) => {
          const title = norm(l.title), cat = norm(l.category ?? ""), tags = (l.tags ?? []).map(norm), desc = norm(l.description ?? "");
          let score = 0;
          for (const w of words) {
            let s = 0;
            if (cat.includes(w) || (cat && w.includes(cat))) s += 5;
            if (tags.some((t) => t.includes(w) || (t && w.includes(t)))) s += 4;
            if (title.includes(w)) s += 3;
            if (desc.includes(w)) s += 1;
            if (s === 0) return { l, score: 0 };
            score += s;
          }
          return { l, score };
        })
        .filter((x) => x.score > 0);
      if (data.sort === "new") scored.sort((a, b) => b.score - a.score);
      else if (data.sort === "popular") scored.sort((a, b) => compareByPopularity(a.l, b.l) || b.score - a.score);
      const page = paginateListings(scored.map((x) => x.l), data.offset, data.limit);
      list = page.items;
      hasMore = page.hasMore;
    } else {
      const page = paginateListings(list, 0, data.limit);
      list = page.items;
      hasMore = page.hasMore;
    }
    let out = list.map(({ description: _d, tags: _t, ...c }) => c as ListingCard);
    // Pro-Spotlight: relevanteste Pro-Treffer oben, faire Rotation (nur bei Relevanz-Sortierung).
    if (data.sort === "new" && out.length > 0) {
      const sellerIds = [...new Set(out.map((l) => l.seller_id))];
      const { data: pros } = await supa.from("profiles").select("id,is_pro,pro_expires_at").in("id", sellerIds).eq("is_pro", true);
      out = applyProSpotlight(
        out,
        new Set((pros ?? []).filter((p) => isProActive(p.is_pro, p.pro_expires_at)).map((p) => p.id)),
      );
    }
    // Einmaliger Boost: höchstens 3 aktive Boosts pro Ansicht ganz oben, mit Label.
    out = applyBoostPriority(out, new Date());
    return { items: await attachDownloadCounts(out), hasMore };
  });

function norm(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/[^a-z0-9]/g, "");
}

function tokens(s: string) {
  return s.toLowerCase().split(/[^a-z0-9äöüß]+/).map(norm).filter((t) => t.length >= 3);
}

export const fetchCategories = createServerFn({ method: "GET" }).handler(async (): Promise<string[]> => {
  const supa = serverPublic();
  const { data } = await supa.from("listings").select("category").eq("status", "published").eq("moderation_status", "approved").eq("kind", "service").limit(500);
  const set = new Set<string>();
  for (const r of data ?? []) if (r.category) set.add(r.category);
  return [...set].sort((a, b) => a.localeCompare(b, "de"));
});


export type ListingPreviewState = "gesperrt" | "pausiert" | "in_pruefung";

export type ListingDetail = ListingCard & {
  price_model: "fixed" | "pwyw";
  billing_interval: "one_time" | "monthly";
  sale_type: "fixed" | "auction";
  auction_start_cents: number | null;
  auction_min_increment_cents: number;
  auction_ends_at: string | null;
  auction_current_bid_cents: number | null;
  auction_current_bidder_id: string | null;
  auction_sold_at: string | null;
  description: string | null;
  tags: string[];
  images: string[];
  shipping_mode: string;
  shipping_price_cents: number;
  shipping_carrier: string | null;
  processing_time: string | null;
  location: string | null;
  condition: string | null;
  stock: number | null;
  has_commercial_license: boolean;
  commercial_price_cents: number;
  license_standard_text: string | null;
  license_commercial_text: string | null;
  order_bump_listing_id: string | null;
  generates_license_key: boolean;
  compatibility: string | null;
  is_public: boolean;
  preview_state: ListingPreviewState | null;
  status: string;
  moderation_status: string;
  moderation_note: string | null;
  pause_reason?: string | null;
  paused_until?: string | null;
  publish_at: string | null;
  scheduled_preview: boolean;
  download_count: number;
  seller: {
    id: string;
    handle: string | null;
    display_name: string | null;
    avatar_url: string | null;
    is_pro: boolean;
    is_verified: boolean;
    pro_expires_at: string | null;
    shop_badges: Json;
    shop_imprint: string | null;
    shop_theme: Json;
    is_founding_creator?: boolean;
    tax_status?: string | null;
    business_name?: string | null;
    business_address?: string | null;
  } | null;
};

const DETAIL_EXTRA_COLS = "has_commercial_license,commercial_price_cents,license_standard_text,license_commercial_text,order_bump_listing_id,generates_license_key,compatibility,auction_start_cents,auction_min_increment_cents,auction_ends_at,auction_current_bid_cents,auction_current_bidder_id,auction_sold_at,publish_at";
const DETAIL_COLS = `${SAFE_COLS},description,tags,images,price_model,billing_interval,shipping_mode,shipping_price_cents,shipping_carrier,processing_time,location,condition,stock,status,moderation_status,moderation_note,pause_reason,paused_until,${DETAIL_EXTRA_COLS}`;
const DETAIL_COLS_WITHOUT_EXTRAS = `${SAFE_COLS},description,tags,images,shipping_mode,shipping_price_cents,shipping_carrier,processing_time,location,condition,stock,status,moderation_status,moderation_note`;

type DetailRow = Omit<ListingDetail, "seller" | "is_public" | "preview_state" | "scheduled_preview" | "download_count"> & {
  status: string;
  moderation_status: string;
  moderation_note: string | null;
};

function normalizeDetailRow(raw: unknown): DetailRow {
  const row = raw as Record<string, unknown>;
  const surcharge = Number(row.commercial_price_cents);
  return {
    ...(row as unknown as DetailRow),
    status: typeof row.status === "string" ? row.status : "draft",
    moderation_status: typeof row.moderation_status === "string" ? row.moderation_status : "pending",
    moderation_note: typeof row.moderation_note === "string" ? row.moderation_note : null,
    pause_reason: typeof row.pause_reason === "string" ? row.pause_reason : null,
    paused_until: typeof row.paused_until === "string" && row.paused_until ? row.paused_until : null,
    publish_at: typeof row.publish_at === "string" && row.publish_at ? row.publish_at : null,
    price_model: row.price_model === "pwyw" ? "pwyw" : "fixed",
    billing_interval: row.billing_interval === "monthly" ? "monthly" : "one_time",
    sale_type: row.sale_type === "auction" ? "auction" : "fixed",
    auction_start_cents: Number.isFinite(Number(row.auction_start_cents)) && Number(row.auction_start_cents) > 0 ? Math.round(Number(row.auction_start_cents)) : null,
    auction_min_increment_cents: Number.isFinite(Number(row.auction_min_increment_cents)) && Number(row.auction_min_increment_cents) > 0 ? Math.round(Number(row.auction_min_increment_cents)) : 100,
    auction_ends_at: typeof row.auction_ends_at === "string" && row.auction_ends_at ? row.auction_ends_at : null,
    auction_current_bid_cents: Number.isFinite(Number(row.auction_current_bid_cents)) && Number(row.auction_current_bid_cents) > 0 ? Math.round(Number(row.auction_current_bid_cents)) : null,
    auction_current_bidder_id: typeof row.auction_current_bidder_id === "string" && row.auction_current_bidder_id ? row.auction_current_bidder_id : null,
    auction_sold_at: typeof row.auction_sold_at === "string" && row.auction_sold_at ? row.auction_sold_at : null,
    has_commercial_license: row.has_commercial_license === true,
    commercial_price_cents: Number.isFinite(surcharge) && surcharge > 0 ? Math.round(surcharge) : 0,
    license_standard_text: typeof row.license_standard_text === "string" && row.license_standard_text.trim() ? row.license_standard_text.trim() : null,
    license_commercial_text: typeof row.license_commercial_text === "string" && row.license_commercial_text.trim() ? row.license_commercial_text.trim() : null,
    order_bump_listing_id: typeof row.order_bump_listing_id === "string" && row.order_bump_listing_id ? row.order_bump_listing_id : null,
    generates_license_key: row.generates_license_key === true,
    compatibility: typeof row.compatibility === "string" && row.compatibility.trim() ? row.compatibility.trim() : null,
  };
}

async function queryListingRow(
  client: SupabaseClient<Database>,
  id: string,
  publicOnly: boolean,
): Promise<DetailRow | null> {
  const run = async (cols: string) => {
    let query = client.from("listings").select(cols).eq("id", id);
    if (publicOnly) {
      query = query.eq("status", "published").eq("moderation_status", "approved").eq("kind", "service");
    }
    return query.maybeSingle();
  };

  const full = await run(DETAIL_COLS);
  if (!full.error) return full.data ? normalizeDetailRow(full.data) : null;
  if (!isMissingListingDetailColumn(full.error)) {
    console.error("fetchListingById query failed.", full.error);
    throw new Error("Produkt konnte nicht geladen werden.");
  }
  console.warn("Listing extension columns are unavailable; using legacy defaults.", full.error);
  const legacy = await run(DETAIL_COLS_WITHOUT_EXTRAS);
  if (legacy.error) {
    console.error("fetchListingById legacy query failed.", legacy.error);
    throw new Error("Produkt konnte nicht geladen werden.");
  }
  return legacy.data ? normalizeDetailRow(legacy.data) : null;
}

async function getPreviewViewer(): Promise<{ userId: string; isAdmin: boolean } | null> {
  try {
    const request = getRequest();
    const header = request?.headers?.get("authorization") ?? "";
    if (!header.startsWith("Bearer ")) return null;
    const token = header.slice(7).trim();
    if (!token) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(token);
    if (userError || !userData.user) return null;
    const { data: roles } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id);
    const roleNames = (roles ?? []).map((row) => String(row.role));
    return {
      userId: userData.user.id,
      isAdmin: roleNames.includes("admin") || roleNames.includes("founder"),
    };
  } catch {
    return null;
  }
}

async function fetchListingDownloadCount(listingId: string): Promise<number> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: sales, error } = await supabaseAdmin
      .from("order_items")
      .select("qty, orders!inner(status)")
      .eq("listing_id", listingId)
      .in("orders.status", ["paid", "fulfilled"]);
    if (error) return 0;
    return (sales ?? []).reduce((sum, sale) => sum + Math.max(1, Number((sale as { qty?: number }).qty) || 1), 0);
  } catch {
    return 0;
  }
}

function adminPauseActive(row: { pause_reason?: string | null; paused_until?: string | null }) {
  return row.pause_reason === "admin_paused" && Boolean(row.paused_until && Date.parse(row.paused_until) > Date.now());
}

function previewStateFor(row: DetailRow): ListingPreviewState | null {
  if (row.moderation_status === "rejected" || row.status === "suspended") return "gesperrt";
  if (row.moderation_status === "pending") return "in_pruefung";
  if (adminPauseActive(row)) return "pausiert";
  if (row.status !== "published") return "pausiert";
  if (row.kind !== "service") return "pausiert";
  return null;
}

export const fetchListingById = createServerFn({ method: "GET" })
  .inputValidator((d: { id: string }) => ({ id: String(d.id) }))
  .handler(async ({ data }): Promise<ListingDetail | null> => {
        const supa = serverPublic();
    const now = new Date();
    let row = await queryListingRow(supa, data.id, true);
    let isPublic = Boolean(row);

    if (!row) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // Öffentliche Vorschaukarte für geplante, noch nicht gestartete Produkte.
      const scheduled = await queryListingRow(supabaseAdmin, data.id, true);
      if (scheduled && !adminPauseActive(scheduled) && isListingPreviewOnly(scheduled.publish_at ?? null, now)) {
        row = scheduled;
        isPublic = false;
      }
      if (!row) {
        const viewer = await getPreviewViewer();
        if (!viewer) return null;
        const raw = await queryListingRow(supabaseAdmin, data.id, false);
        if (!raw) return null;
        if (!viewer.isAdmin && raw.seller_id !== viewer.userId) return null;
        row = raw;
        isPublic =
          raw.status === "published" &&
          raw.moderation_status === "approved" &&
          raw.kind === "service" &&
          !adminPauseActive(raw) &&
          isListingLive(raw.publish_at ?? null, now);
      }
    }
    if (!row) return null;
    const scheduledPreview =
      row.status === "published" &&
      row.moderation_status === "approved" &&
      row.kind === "service" &&
      !adminPauseActive(row) &&
      isListingPreviewOnly(row.publish_at ?? null, now);
    if (scheduledPreview) isPublic = false;

    type SellerProfile = {
      id: string;
      handle: string | null;
      display_name: string | null;
      avatar_url: string | null;
      is_pro: boolean;
      pro_expires_at: string | null;
      is_verified: boolean;
      shop_badges: Json;
      shop_theme: Json;
      tax_status?: string | null;
      payout_name?: string | null;
      payout_address?: string | null;
    };
    let seller: SellerProfile | null = null;
    if (scheduledPreview) {
      // Vorschau: keine Steuer-, Auszahlungs- oder Impressumsdaten laden.
      const previewSeller = await supa
        .from("profiles")
        .select("id,handle,display_name,avatar_url,is_pro,pro_expires_at,is_verified,shop_badges")
        .eq("id", row.seller_id)
        .maybeSingle();
      if (!previewSeller.error) seller = (previewSeller.data ?? null) as SellerProfile | null;
      else console.warn("Listing seller profile is unavailable.", previewSeller.error);
    } else {
      const sellerResult = await supa
        .from("profiles")
        .select("id,handle,display_name,avatar_url,is_pro,pro_expires_at,is_verified,shop_badges,shop_theme,tax_status,payout_name,payout_address")
        .eq("id", row.seller_id)
        .maybeSingle();
      if (!sellerResult.error) {
        seller = (sellerResult.data ?? null) as SellerProfile | null;
      } else {
        const fallbackSeller = await supa
          .from("profiles")
          .select("id,handle,display_name,avatar_url,is_pro,pro_expires_at,is_verified,shop_badges,shop_theme")
          .eq("id", row.seller_id)
          .maybeSingle();
        if (!fallbackSeller.error) seller = (fallbackSeller.data ?? null) as SellerProfile | null;
        else console.warn("Listing seller profile is unavailable.", fallbackSeller.error);
      }
    }
    let isFoundingCreator = false;
    try {
      const foundingClient = supa as unknown as SupabaseClient;
      const founding = await foundingClient.from("founding_creator_ids").select("user_id").eq("user_id", row.seller_id).maybeSingle();
      isFoundingCreator = !founding.error && Boolean(founding.data);
    } catch {
      isFoundingCreator = false;
    }
    let activeSeller = null;
    if (seller) {
      const baseSeller = {
        ...seller,
        is_pro: isProActive(seller.is_pro, seller.pro_expires_at),
        is_founding_creator: isFoundingCreator,
      };
      activeSeller = scheduledPreview
        ? minimizeScheduledPreviewSeller(baseSeller as unknown as Record<string, unknown>)
        : {
            ...baseSeller,
            shop_imprint: await fetchPublicShopImprint(supa, seller.id),
            tax_status: seller.tax_status ?? null,
            // Privat/Hobby: Wohnadresse bleibt intern. Nur gewerbliche Verkäufer zeigen Anbieter-Infos.
            business_name: seller.tax_status === "business" ? seller.payout_name ?? null : null,
            business_address: seller.tax_status === "business" ? seller.payout_address ?? null : null,
          };
    }
    const downloadCount = scheduledPreview ? 0 : await fetchListingDownloadCount(row.id);
    return {
      ...(scheduledPreview ? minimizeScheduledPreviewListing(row) : row),
      is_public: isPublic,
      preview_state: isPublic ? null : previewStateFor(row),
      scheduled_preview: scheduledPreview,
      download_count: downloadCount,
      seller: activeSeller as ListingDetail["seller"],
    };
  });

export type CartOrderBump = { source_listing_id: string; listing: ListingCard };

/** Öffentliche Zusatz-Empfehlungen für Produkte im Warenkorb. */
export const fetchCartOrderBumps = createServerFn({ method: "GET" })
  .inputValidator((d: { listingIds?: unknown }) => ({
    listingIds: [...new Set((Array.isArray(d?.listingIds) ? d.listingIds : []).map((value) => String(value)).filter(Boolean))].slice(0, 50),
  }))
  .handler(async ({ data }): Promise<CartOrderBump[]> => {
    if (!data.listingIds.length) return [];
    const supa = serverPublic();
    const { data: sources, error } = await supa
      .from("listings")
      .select("id,order_bump_listing_id,sale_type")
      .in("id", data.listingIds);
    if (error) {
      if (!isMissingListingDetailColumn(error)) console.warn("Cart order bumps unavailable.", error);
      return [];
    }
    const pairs = (sources ?? []).filter(
      (source) =>
        source.order_bump_listing_id &&
        source.order_bump_listing_id !== source.id &&
        source.sale_type !== "auction" &&
        data.listingIds.includes(source.id),
    );
    const bumpIds = [...new Set(pairs.map((source) => source.order_bump_listing_id!))];
    if (!bumpIds.length) return [];
    const { data: bumps, error: bumpError } = await supa
      .from("listings")
      .select(SAFE_COLS)
      .in("id", bumpIds)
      .eq("status", "published")
      .eq("moderation_status", "approved")
      .eq("kind", "service")
      .eq("sale_type", "fixed")
      .eq("billing_interval", "one_time");
    if (bumpError) throw new Error("Zusatz-Empfehlungen konnten nicht geladen werden.");
    const bumpById = new Map((bumps ?? []).map((listing) => [listing.id, listing as ListingCard]));
    const result = pairs.flatMap((source) => {
      const listing = bumpById.get(source.order_bump_listing_id!);
      return listing ? [{ source_listing_id: source.id, listing }] : [];
    });
    const counted = new Map(
      (await attachDownloadCounts(result.map((entry) => entry.listing))).map((listing) => [listing.id, listing]),
    );
    return result.map((entry) => ({
      ...entry,
      listing: counted.get(entry.listing.id) ?? entry.listing,
    }));
  });

export const fetchRelatedListings = createServerFn({ method: "GET" })
  .inputValidator((d: { id: string; sellerId: string; category?: string | null }) => ({
    id: String(d.id),
    sellerId: String(d.sellerId),
    category: d.category ? String(d.category) : null,
  }))
  .handler(async ({ data }): Promise<{ fromShop: ListingCard[]; similar: ListingCard[] }> => {
    const supa = serverPublic();
    const { data: fromShopRows } = await supa
      .from("listings")
      .select(SAFE_COLS)
      .eq("seller_id", data.sellerId)
      .eq("status", "published").eq("moderation_status", "approved")
      .eq("kind", "service")
      .neq("id", data.id)
      .order("created_at", { ascending: false })
      .limit(4);

    const { data: me } = await supa.from("listings").select("title,category,tags").eq("id", data.id).maybeSingle();
    const { data: pool } = await supa
      .from("listings")
      .select(SAFE_COLS + ",tags")
      .eq("status", "published").eq("moderation_status", "approved")
      .eq("kind", "service")
      .neq("id", data.id)
      .order("created_at", { ascending: false })
      .limit(300);
    const poolRows = ((pool ?? []) as unknown as (ListingCard & { tags: string[] | null })[]).map((row) => ({
      ...row,
      tags: row.tags ?? [],
    }));
    const selected = selectRelated({
      currentId: data.id,
      sellerId: data.sellerId,
      currentTitle: me?.title ?? "",
      currentCategory: me?.category ?? data.category ?? null,
      currentTags: (me?.tags ?? []) as string[],
      fromShop: (fromShopRows ?? []) as ListingCard[],
      pool: poolRows as (ListingCard & { tags: string[] | null })[],
      limit: 4,
    });
    const strip = (row: ListingCard & { tags?: string[] | null }): ListingCard => {
      const { tags: _tags, ...card } = row;
      return card as ListingCard;
    };
    const [fromShopWithCounts, similarWithCounts] = await Promise.all([
      attachDownloadCounts(selected.fromShop.map(strip)),
      attachDownloadCounts(selected.similar.map(strip)),
    ]);
    return { fromShop: fromShopWithCounts, similar: similarWithCounts };
  });

/** Bis zu 4 Empfehlungen für den Warenkorb: gleiche Shops, dann Kategorie/Tags, danach neueste Produkte. */
export const fetchCartRecommendations = createServerFn({ method: "GET" })
  .inputValidator((d: { listingIds?: unknown; excludeSellerId?: string | null }) => ({
    listingIds: [...new Set((Array.isArray(d?.listingIds) ? d.listingIds : []).map((value) => String(value)).filter(Boolean))].slice(0, 50),
    excludeSellerId: d?.excludeSellerId ? String(d.excludeSellerId) : null,
  }))
  .handler(async ({ data }): Promise<(ListingCard & { seller_handle?: string | null })[]> => {
    const supa = serverPublic();
    const { data: poolRows, error: poolError } = await supa
      .from("listings")
      .select(SAFE_COLS + ",tags")
      .eq("status", "published")
      .eq("moderation_status", "approved")
      .eq("kind", "service")
      .eq("billing_interval", "one_time")
      .order("created_at", { ascending: false })
      .limit(300);
    if (poolError || !poolRows?.length) return [];
    const allPool = poolRows as unknown as (ListingCard & { tags: string[] | null })[];

    const picked: typeof allPool = [];
    const seen = new Set<string>();
    const take = (row: typeof allPool[number]) => {
      if (picked.length >= 4 || seen.has(row.id)) return;
      seen.add(row.id);
      picked.push(row);
    };

    let cartIds = new Set<string>();
    if (data.listingIds.length) {
      const { data: cartRows, error } = await supa
        .from("listings")
        .select(SAFE_COLS + ",tags")
        .in("id", data.listingIds);
      if (!error && cartRows?.length) {
        const cart = cartRows as unknown as (ListingCard & { tags: string[] | null })[];
        cartIds = new Set(cart.map((row) => row.id));
        const sellerIds = [...new Set(cart.map((row) => row.seller_id))];
        const categories = [...new Set(cart.map((row) => row.category).filter((value): value is string => Boolean(value)))];
        const tags = [...new Set(cart.flatMap((row) => row.tags ?? []))];
        const pool = allPool.filter(
          (row) => !cartIds.has(row.id) && (!data.excludeSellerId || row.seller_id !== data.excludeSellerId),
        );
        for (const sellerId of sellerIds) {
          for (const row of pool.filter((item) => item.seller_id === sellerId)) take(row);
        }
        if (picked.length < 4) {
          const byCategory = pool.filter((row) => categories.includes(row.category ?? ""));
          const byTags = pool.filter((row) => (row.tags ?? []).some((tag) => tags.includes(tag)));
          for (const row of [...byCategory, ...byTags]) take(row);
        }
      }
    }

    // Fallback: freie Plätze mit den neuesten digitalen Produkten auffüllen (nur Warenkorb-Artikel ausgeschlossen).
    if (picked.length < 4) {
      for (const row of allPool) {
        if (cartIds.has(row.id)) continue;
        take(row);
      }
    }
    const pickedSellerIds = [...new Set(picked.map((row) => row.seller_id))];
    const { data: sellerRows } = pickedSellerIds.length
      ? await supa.from("profiles").select("id,handle").in("id", pickedSellerIds)
      : { data: [] as { id: string; handle: string | null }[] };
    const handleBySeller = new Map((sellerRows ?? []).map((row) => [row.id, row.handle]));
    const result = picked.slice(0, 4).map(({ tags: _tags, ...card }) => ({
      ...(card as ListingCard),
      seller_handle: handleBySeller.get(card.seller_id) ?? null,
    }));
    return attachDownloadCounts(result);
  });

/** "Momentan beliebt": echte Kategorien/Tags aus öffentlichen Produkten, sonst seriöser Übergang. */
export const fetchPopularSearches = createServerFn({ method: "GET" }).handler(async (): Promise<string[]> => {
  try {
    const supa = serverPublic();
    const { data } = await supa
      .from("listings")
      .select("category,tags")
      .eq("status", "published")
      .eq("moderation_status", "approved")
      .eq("kind", "service")
      .order("created_at", { ascending: false })
      .limit(120);
    const counts = new Map<string, { label: string; count: number }>();
    for (const row of data ?? []) {
      const values = [row.category, ...(row.tags ?? [])].filter((value): value is string => Boolean(value?.trim()));
      for (const value of values) {
        const label = value.trim().replace(/\s+/g, " ").slice(0, 40);
        const key = label.toLowerCase();
        const prev = counts.get(key);
        counts.set(key, { label: prev?.label ?? label, count: (prev?.count ?? 0) + 1 });
      }
    }
    const ranked = [...counts.values()]
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "de"))
      .map((entry) => entry.label)
      .slice(0, SEARCH_POPULAR_LIMIT);
    if (ranked.length >= 3) return ranked;
    return [...new Set([...ranked, ...SEARCH_POPULAR_FALLBACK])].slice(0, SEARCH_POPULAR_LIMIT);
  } catch {
    return [...SEARCH_POPULAR_FALLBACK].slice(0, SEARCH_POPULAR_LIMIT);
  }
});

export type QuickSearchProduct = {
  id: string;
  title: string;
  cover_url: string | null;
  price_cents: number;
  seller_handle: string | null;
};

export type QuickSearchShop = {
  id: string;
  handle: string;
  display_name: string | null;
  image_url: string | null;
};

export type QuickSearchResult = {
  products: QuickSearchProduct[];
  shops: QuickSearchShop[];
};

/** Live-Suche für das Suchfeld: maximal 10 öffentliche, aktive Treffer. */
export const fetchQuickSearch = createServerFn({ method: "GET" })
  .inputValidator((d: { q?: string }) => ({ q: String(d?.q ?? "").trim().slice(0, 80) }))
  .handler(async ({ data }): Promise<QuickSearchResult> => {
    if (!data.q) return { products: [], shops: [] };
    const supa = serverPublic();
    const [{ data: listingRows, error: listingError }, { data: profileRows, error: profileError }] = await Promise.all([
      supa
        .from("listings")
        .select(SAFE_COLS + ",description,tags")
        .eq("status", "published")
        .eq("moderation_status", "approved")
        .eq("kind", "service")
        .order("created_at", { ascending: false })
        .limit(500),
      supa
        .from("profiles")
        .select("id,handle,display_name,avatar_url,banner_url,banned,suspended_until")
        .not("handle", "is", null)
        .limit(300),
    ]);
    if (listingError) throw new Error("Suchergebnisse konnten nicht geladen werden.");
    const handleRows = (profileError ? [] : (profileRows ?? [])).filter(
      (profile) => !profile.banned && (!profile.suspended_until || Date.parse(profile.suspended_until) <= Date.now()),
    );
    const handleById = new Map(handleRows.map((profile) => [profile.id, profile.handle]));
    const products = rankSearchItems(
      ((listingRows ?? []) as unknown as (ListingCard & { description: string | null; tags: string[] | null })[]).map((row) => ({
        ...row,
        sellerHandle: handleById.get(row.seller_id) ?? null,
      })),
      data.q,
      SEARCH_RESULT_LIMIT,
    ).map((row) => ({
      id: row.id,
      title: row.title,
      cover_url: row.cover_url,
      price_cents: row.price_cents,
      seller_handle: row.sellerHandle ?? null,
    }));
    const shops = profileError
      ? []
      : rankSearchItems(
          handleRows.map((profile) => ({
            ...profile,
            title: profile.display_name ?? profile.handle ?? "",
            sellerHandle: profile.handle,
          })),
          data.q,
          Math.max(0, SEARCH_RESULT_LIMIT - products.length),
        ).map((profile) => ({
          id: profile.id,
          handle: profile.handle ?? "",
          display_name: profile.display_name,
          image_url: profile.banner_url || profile.avatar_url || null,
        })).filter((shop) => Boolean(shop.handle));
    return { products, shops: shops.slice(0, Math.max(0, SEARCH_RESULT_LIMIT - products.length)) };
  });

export const fetchShopByHandle = createServerFn({ method: "GET" })
  .inputValidator((d: { handle: string }) => ({ handle: String(d.handle) }))
  .handler(async ({ data }) => {
        const supa = serverPublic();
    const cols = "id,handle,display_name,bio,avatar_url,theme_color,banner_url,shop_sections,highlight_listing_id,is_pro,pro_expires_at,is_verified,shop_badges,shop_theme,shop_shipping_default,banned,suspended_until";
    const h = decodeURIComponent(data.handle).trim().replace(/^@/, "").toLowerCase().slice(0, 64);
    const safe = h.replace(/[^a-z0-9-]/gi, "");
    const handleResult = await supa.from("profiles").select(cols).ilike("handle", h).maybeSingle();
    if (handleResult.error) throw new Error("Shop konnte nicht geladen werden.");
    let profile = handleResult.data;
    if (!profile && /^[0-9a-f-]{36}$/i.test(h)) {
      const idResult = await supa.from("profiles").select(cols).eq("id", h).maybeSingle();
      if (idResult.error) throw new Error("Shop konnte nicht geladen werden.");
      profile = idResult.data;
    }
    if (!profile && safe) {
      const nameResult = await supa
        .from("profiles")
        .select(cols)
        .ilike("display_name", `%${safe}%`)
        .limit(1)
        .maybeSingle();
      if (nameResult.error) throw new Error("Shop konnte nicht geladen werden.");
      profile = nameResult.data;
    }
    if (!profile && safe) {
      const handleMatchResult = await supa
        .from("profiles")
        .select(cols)
        .ilike("handle", `${safe}-%`)
        .limit(1)
        .maybeSingle();
      if (handleMatchResult.error) throw new Error("Shop konnte nicht geladen werden.");
      profile = handleMatchResult.data;
    }
    if (!profile) return null;
    const access = profile as { banned?: boolean | null; suspended_until?: string | null };
    if (access.banned || (access.suspended_until && Date.parse(access.suspended_until) > Date.now())) return null;
    const { data: listings, error: listingsError } = await supa
      .from("listings")
      .select(SAFE_COLS)
      .eq("seller_id", profile.id)
      .eq("status", "published").eq("moderation_status", "approved")
      .eq("kind", "service")
      .order("created_at", { ascending: false });
    if (listingsError) throw new Error("Produkte dieses Shops konnten nicht geladen werden.");

    const { data: reviews } = await supa
      .from("reviews")
      .select("id,rating,order_id,buyer_id,listing_id")
      .eq("seller_id", profile.id);
    const shopImprint = await fetchPublicShopImprint(supa, profile.id);
    const count = reviews?.length ?? 0;
    const avg = count > 0 ? Math.round(((reviews ?? []).reduce((a, r) => a + (r.rating ?? 0), 0) / count) * 10) / 10 : 0;
    let verifiedCount = 0;
    if (reviews?.length) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const orderIds = [...new Set(reviews.map((review) => review.order_id))];
        const listingIds = [...new Set(reviews.map((review) => review.listing_id))];
        const [{ data: paidOrders }, { data: paidItems }] = await Promise.all([
          supabaseAdmin
            .from("orders")
            .select("id,buyer_id")
            .in("id", orderIds)
            .in("status", ["paid", "fulfilled"]),
          supabaseAdmin
            .from("order_items")
            .select("order_id,listing_id")
            .in("order_id", orderIds)
            .in("listing_id", listingIds),
        ]);
        const buyerByOrder = new Map((paidOrders ?? []).map((order) => [order.id, order.buyer_id]));
        const itemSet = new Set((paidItems ?? []).map((item) => `${item.order_id}:${item.listing_id}`));
        verifiedCount = reviews.filter(
          (review) =>
            buyerByOrder.get(review.order_id) === review.buyer_id &&
            itemSet.has(`${review.order_id}:${review.listing_id}`),
        ).length;
      } catch (error) {
        console.warn("Verified shop reviews unavailable.", error);
      }
    }

    return {
      profile: { ...profile, is_pro: isProActive(profile.is_pro, profile.pro_expires_at), shop_imprint: shopImprint },
      listings: await attachDownloadCounts((listings ?? []) as ListingCard[]),
      rating: { avg, count, verified: verifiedCount },
    };
  });

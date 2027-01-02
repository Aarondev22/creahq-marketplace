import { createServerFn } from "@tanstack/react-start";
import { directPublishState } from "@/lib/visibility-rules";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isProActive } from "@/lib/shopTheme";
import { validatePaidPriceCents } from "@/lib/launch-rules";
import { validateCommercialLicenseInput } from "@/lib/license-pricing";
import {
  getDailyListingLimit,
  getEffectiveStorageQuotaBytes,
  getListingLimit,
  getListingLimitError,
  getStorageAddonMonthlyCents,
  getStorageQuotaError,
  getStorageQuotaLabel,
  normalizeStorageAddonSteps,
  sumFileSizes,
} from "@/lib/listing-limits";
import { normalizeSellerTaxStatus, type SellerTaxStatus } from "@/lib/tax-rules";
import { auctionEndsAt, isAuctionDurationDays, validateAuctionSetup } from "@/lib/auction-rules";
import { canEditScheduledPublish, isListingLive, validateScheduledPublishAt } from "@/lib/scheduled-publish-rules";
import { pauseListingsOverStorageQuota } from "@/lib/storage-limit-pause.server";
import { STORAGE_ADDON_PRICE_CENTS_PER_STEP, STORAGE_ADDON_STEP_GB } from "@/lib/listing-limits";
import {
  isStripeSubscriptionEnded,
  planStorageAddonChange,
  storageAddonEntitlement,
} from "@/lib/storage-addon-rules";

const SELLER_TAX_STATUS_MESSAGE =
  "Bitte wähle zuerst deinen Steuerstatus (Kleinunternehmer oder gewerblicher Verkäufer), bevor du dein erstes Produkt veröffentlichst.";

/** Liest profiles.tax_status und toleriert eine noch fehlende Spalte. */
async function fetchSellerTaxStatus(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{ status: SellerTaxStatus | null; columnAvailable: boolean }> {
  const { data, error } = await supabase
    .from("profiles")
    .select("tax_status")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    if (error.code === "42703" || error.code === "PGRST204") {
      return { status: null, columnAvailable: false };
    }
    throw new Error("Dein Steuerstatus konnte nicht geladen werden.");
  }
  return {
    status: normalizeSellerTaxStatus((data as { tax_status?: unknown } | null)?.tax_status),
    columnAvailable: true,
  };
}

export const saveSellerTaxStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { status: unknown }) => ({ status: normalizeSellerTaxStatus(d?.status) }))
  .handler(async ({ data, context }): Promise<{ status: SellerTaxStatus }> => {
    if (!data.status) throw new Error("Bitte wähle deinen Steuerstatus aus.");
    const { error } = await context.supabase
      .from("profiles")
      .update({ tax_status: data.status })
      .eq("id", context.userId);
    if (error) {
      if (error.code === "42703" || error.code === "PGRST204") {
        throw new Error("Die Datenbankspalte für den Steuerstatus fehlt. Bitte führe die neueste Migration aus.");
      }
      throw new Error("Dein Steuerstatus konnte nicht gespeichert werden.");
    }
    return { status: data.status };
  });

async function fetchListingQuota(userId: string, isPro: boolean) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [activeResult, salesResult] = await Promise.all([
    supabaseAdmin
      .from("listings")
      .select("id", { count: "exact", head: true })
      .eq("seller_id", userId)
      .eq("status", "published"),
    supabaseAdmin
      .from("order_items")
      .select("id, orders!inner(status)", { count: "exact", head: true })
      .eq("seller_id", userId)
      .gt("unit_price_cents", 0)
      .in("orders.status", ["paid", "fulfilled"]),
  ]);
  if (activeResult.error) throw new Error("Deine aktiven Produkte konnten nicht gezählt werden.");
  if (salesResult.error) throw new Error("Deine abgeschlossenen Verkäufe konnten nicht geladen werden.");
  const activeListings = activeResult.count ?? 0;
  const completedSales = salesResult.count ?? 0;
  return { activeListings, completedSales, listingLimit: getListingLimit(isPro, completedSales) };
}

export type CreateListingInput = {
  title: string;
  description: string;
  category: string;
  kind: "digital" | "service";
  priceCents: number;
  priceModel: "fixed" | "pwyw";
  billingInterval: "one_time" | "monthly";
  saleType?: "fixed" | "auction";
  auctionMinIncrementCents?: number;
  auctionDurationDays?: number;
  publishAt?: string | null;
  hasCommercialLicense?: boolean;
  commercialPriceCents?: number;
  licenseStandardText?: string;
  licenseCommercialText?: string;
  orderBumpListingId?: string | null;
  generatesLicenseKey?: boolean;
  compatibility?: string;
  shippingMode: "included" | "extra" | "digital";
  shippingPriceCents: number;
  location: string;
  condition: string;
  stock: number | null;
  images: string[];
  acceptedRules: boolean;
  shopImprint?: string;
  shippingCarrier?: string;
  processingTime?: string;
  downloadFileName?: string;
  downloadFileSize?: number;
  downloadFiles?: { name: string; size: number }[];
};

const SHOP_IMPRINT_REQUIRED_MESSAGE =
  "Rechtliche Angaben des Shops (Impressum gem. § 5 DDG) sind vor dem ersten Verkauf gesetzlich vorgeschrieben.";
const SHOP_IMPRINT_SCHEMA_MESSAGE =
  "Die Impressumsangaben können nicht gespeichert werden, weil die Datenbankspalte noch fehlt. Bitte aktualisiere die Datenbank und versuche es erneut.";

function isMissingShopImprintColumn(error: { code?: string; message?: string }) {
  return (
    (error.code === "42703" || error.code === "PGRST204") &&
    (error.message ?? "").toLowerCase().includes("shop_imprint")
  );
}

async function fetchSellerProfile(supabase: SupabaseClient<Database>, userId: string) {
  const result = await supabase
    .from("profiles")
    .select("is_pro,pro_expires_at,shop_imprint")
    .eq("id", userId)
    .maybeSingle();

  if (!result.error) {
    return { profile: result.data, shopImprintColumnAvailable: true };
  }
  if (!isMissingShopImprintColumn(result.error)) {
    throw new Error(result.error.message);
  }

  console.warn("profiles.shop_imprint is unavailable; loading seller status without it.", result.error);
  const fallback = await supabase
    .from("profiles")
    .select("is_pro,pro_expires_at")
    .eq("id", userId)
    .maybeSingle();
  if (fallback.error) throw new Error(fallback.error.message);
  return {
    profile: fallback.data ? { ...fallback.data, shop_imprint: null } : null,
    shopImprintColumnAvailable: false,
  };
}

/** Impressum ist optional und blockiert das erste Produkt nicht mehr. */
async function ensureShopImprint(
  supabase: SupabaseClient<Database>,
  userId: string,
  submittedImprint: string | undefined,
) {
  const shopImprint = String(submittedImprint ?? "").trim();
  if (!shopImprint) return;
  if (shopImprint.length > 2000) throw new Error("Die rechtlichen Angaben dürfen höchstens 2.000 Zeichen enthalten.");
  const { profile, shopImprintColumnAvailable } = await fetchSellerProfile(supabase, userId);
  if (profile?.shop_imprint?.trim()) return;
  if (!shopImprintColumnAvailable) return;
  const { error: updateError } = await supabase
    .from("profiles")
    .update({ shop_imprint: shopImprint })
    .eq("id", userId);
  if (updateError && !isMissingShopImprintColumn(updateError)) {
    throw new Error("Die rechtlichen Shop-Angaben konnten nicht gespeichert werden.");
  }
}

async function fetchStorageUsedBytes(userId: string): Promise<number> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("listing_files")
    .select("size_bytes")
    .eq("seller_id", userId);
  if (error) throw new Error("Dein Speicherverbrauch konnte nicht geprüft werden.");
  return sumFileSizes((data ?? []).map((file) => file.size_bytes));
}

/** Liest profiles.extra_storage_steps und toleriert eine noch fehlende Spalte. */
async function fetchExtraStorageSteps(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<number> {
  const { data, error } = await supabase
    .from("profiles")
    .select("extra_storage_steps")
    .eq("id", userId)
    .maybeSingle();
  if (error) return 0;
  return normalizeStorageAddonSteps((data as { extra_storage_steps?: unknown } | null)?.extra_storage_steps);
}

const ALLOWED = new Set(["zip","rar","7z","stl","obj","blend","pdf","png","jpg","jpeg","svg","mp3","wav","midi","epub"]);
const BLOCKED = new Set(["exe","bat","cmd","msi","vbs","js","sh","php"]);

function listingExtras(input: CreateListingInput) {
  const hasCommercialLicense = input.hasCommercialLicense === true;
  const commercialPriceCents = Math.round(Number(input.commercialPriceCents ?? 0));
  const commercialError = validateCommercialLicenseInput(hasCommercialLicense, commercialPriceCents);
  if (commercialError) throw new Error(commercialError);
  return {
    has_commercial_license: hasCommercialLicense,
    commercial_price_cents: hasCommercialLicense ? commercialPriceCents : 0,
    generates_license_key: input.generatesLicenseKey === true,
    compatibility: String(input.compatibility ?? "").trim().slice(0, 200) || null,
    license_standard_text: String(input.licenseStandardText ?? "").trim().slice(0, 600) || null,
    license_commercial_text: hasCommercialLicense
      ? String(input.licenseCommercialText ?? "").trim().slice(0, 600) || null
      : null,
  };
}

async function resolveOrderBumpListing(
  supabase: SupabaseClient<Database>,
  userId: string,
  rawId: string | null | undefined,
  selfId?: string,
  currentBumpId?: string | null,
): Promise<string | null> {
  const id = String(rawId ?? "").trim();
  if (!id) return null;
  if (selfId && id === selfId) {
    throw new Error("Ein Produkt kann nicht auf sich selbst als Zusatz-Empfehlung verweisen.");
  }
  if (currentBumpId && id === currentBumpId) {
    // Eine bereits verknüpfte Empfehlung darf auch dann bestehen bleiben, wenn sie inzwischen pausiert ist.
    const { data, error } = await supabase
      .from("listings")
      .select("id")
      .eq("id", id)
      .eq("seller_id", userId)
      .maybeSingle();
    if (error) throw new Error("Die Zusatz-Empfehlung konnte nicht geprüft werden.");
    if (!data) throw new Error("Die Zusatz-Empfehlung konnte nicht geprüft werden.");
    return data.id;
  }
  const { data, error } = await supabase
    .from("listings")
    .select("id,status,moderation_status,kind,sale_type")
    .eq("id", id)
    .eq("seller_id", userId)
    .maybeSingle();
  if (error) throw new Error("Die Zusatz-Empfehlung konnte nicht geprüft werden.");
  if (!data || data.status !== "published" || data.moderation_status !== "approved" || data.kind !== "digital" || data.sale_type === "auction") {
    throw new Error("Die Zusatz-Empfehlung muss ein eigenes aktives Digitalprodukt mit Festpreis sein.");
  }
  return data.id;
}

function validateFixedPriceModel(priceModel: unknown) {
  if (priceModel !== "fixed") {
    throw new Error("Wunschpreis wird nicht mehr unterstützt. Bitte einen Festpreis wählen.");
  }
}

type ListingSaleState = {
  sale_type?: string | null;
  auction_start_cents?: number | null;
  auction_min_increment_cents?: number | null;
  auction_ends_at?: string | null;
  auction_current_bid_cents?: number | null;
  auction_current_bidder_id?: string | null;
  auction_sold_at?: string | null;
};

type ListingSaleFields = {
  sale_type: "fixed" | "auction";
  auction_start_cents: number | null;
  auction_min_increment_cents: number;
  auction_ends_at: string | null;
  auction_current_bid_cents: number | null;
  auction_current_bidder_id: string | null;
  auction_sold_at: string | null;
};

/** Bestimmt Festpreis- oder Auktionsfelder und schützt laufende Auktionen mit Geboten. */
function resolveListingSaleFields(
  input: Pick<CreateListingInput, "saleType" | "auctionMinIncrementCents" | "auctionDurationDays">,
  priceCents: number,
  existing?: ListingSaleState,
): ListingSaleFields {
  const requested = input.saleType === "auction" ? "auction" : "fixed";
  const wasAuction = existing?.sale_type === "auction";
  const hasBids = wasAuction && existing?.auction_current_bid_cents != null;

  if (wasAuction && existing?.auction_sold_at) {
    throw new Error("Bezahlte Auktionen können nicht mehr bearbeitet werden.");
  }
  if (requested === "fixed") {
    if (hasBids) {
      throw new Error("Eine Auktion mit Geboten kann nicht in einen Festpreis umgewandelt werden.");
    }
    return {
      sale_type: "fixed",
      auction_start_cents: null,
      auction_min_increment_cents: 100,
      auction_ends_at: null,
      auction_current_bid_cents: null,
      auction_current_bidder_id: null,
      auction_sold_at: null,
    };
  }

  const incrementCents = Math.round(
    Number(input.auctionMinIncrementCents ?? (hasBids ? existing?.auction_min_increment_cents ?? 100 : 100)),
  );
  const durationDays = Number(input.auctionDurationDays ?? 7);

  if (hasBids) {
    const lockedStart = existing?.auction_start_cents ?? priceCents;
    return {
      sale_type: "auction",
      auction_start_cents: lockedStart,
      auction_min_increment_cents: existing?.auction_min_increment_cents ?? 100,
      auction_ends_at: existing?.auction_ends_at ?? auctionEndsAt(7).toISOString(),
      auction_current_bid_cents: existing?.auction_current_bid_cents ?? null,
      auction_current_bidder_id: existing?.auction_current_bidder_id ?? null,
      auction_sold_at: null,
    };
  }

  const startCents = priceCents;
  const error = validateAuctionSetup({
    startCents,
    incrementCents,
    durationDays: isAuctionDurationDays(durationDays) ? durationDays : 7,
  });
  if (error) throw new Error(error);
  const stillRunning = wasAuction && existing?.auction_ends_at
    ? new Date(existing.auction_ends_at).getTime() > Date.now()
    : false;
  return {
    sale_type: "auction",
    auction_start_cents: startCents,
    auction_min_increment_cents: incrementCents,
    auction_ends_at: stillRunning ? existing!.auction_ends_at! : auctionEndsAt(durationDays).toISOString(),
    auction_current_bid_cents: null,
    auction_current_bidder_id: null,
    auction_sold_at: null,
  };
}

function validateDigitalFile(input: CreateListingInput, isPro: boolean, usedBytes = 0, extraStorageSteps = 0) {
  if (input.kind !== "digital") return;
  const files = input.downloadFiles ?? (input.downloadFileName ? [{ name: input.downloadFileName, size: input.downloadFileSize ?? 0 }] : []);
  for (const file of files) {
    const extension = file.name.toLowerCase().split(".").pop() ?? "";
    if (BLOCKED.has(extension)) throw new Error("Gefährliche ausführbare Dateien sind nicht erlaubt.");
    if (!ALLOWED.has(extension)) throw new Error("Dieser Dateityp ist für digitale Produkte nicht erlaubt.");
  }
  const totalSize = sumFileSizes(files.map((file) => file.size));
  const totalError = getStorageQuotaError(usedBytes, totalSize, isPro, extraStorageSteps);
  if (totalError) throw new Error(totalError);
}

export type CreateListingResult = {
  id: string;
  moderation: "approved" | "pending";
  note: string | null;
};

export type EditableListing = {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  kind: "digital" | "service";
  price_cents: number;
  price_model: "fixed" | "pwyw";
  billing_interval: "one_time" | "monthly";
  sale_type: "fixed" | "auction";
  auction_start_cents: number | null;
  auction_min_increment_cents: number;
  auction_ends_at: string | null;
  auction_current_bid_cents: number | null;
  auction_sold_at: string | null;
  publish_at: string | null;
  has_commercial_license: boolean;
  commercial_price_cents: number;
  license_standard_text: string | null;
  license_commercial_text: string | null;
  order_bump_listing_id: string | null;
  generates_license_key: boolean;
  compatibility: string | null;
  shipping_mode: "included" | "extra" | "digital";
  shipping_price_cents: number;
  location: string | null;
  condition: string | null;
  stock: number | null;
  images: string[];
  shipping_carrier: string | null;
  processing_time: string | null;
  has_download: boolean;
  files: { id: string; file_name: string; size_bytes: number | null }[];
};

export const fetchListingForEdit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => ({ id: String(d.id) }))
  .handler(async ({ data, context }): Promise<EditableListing | null> => {
    const baseCols = "id,title,description,category,kind,price_cents,price_model,billing_interval,sale_type,auction_start_cents,auction_min_increment_cents,auction_ends_at,auction_current_bid_cents,auction_sold_at,publish_at,has_commercial_license,commercial_price_cents,license_standard_text,license_commercial_text,order_bump_listing_id,generates_license_key,compatibility,shipping_mode,shipping_price_cents,location,condition,stock,images,shipping_carrier,processing_time";
    const { data: listing, error } = await context.supabase
      .from("listings")
      .select(baseCols)
      .eq("id", data.id)
      .eq("seller_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!listing) return null;
    const { data: files, error: fileError } = await context.supabase
      .from("listing_files")
      .select("id,file_name,size_bytes")
      .eq("listing_id", data.id)
      .eq("seller_id", context.userId);
    if (fileError) throw new Error(fileError.message);
    return {
      ...listing,
      files: files ?? [],
      has_download: (files?.length ?? 0) > 0,
    } as EditableListing;
  });

export const updateListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: CreateListingInput & { id: string }) => ({ ...d, id: String(d.id) }))
  .handler(async ({ data, context }): Promise<CreateListingResult> => {
    if (data.kind !== "digital") {
      throw new Error("CreaHQ unterstützt derzeit nur digitale Produkte.");
    }
    if (!data.acceptedRules) throw new Error("Bitte akzeptiere zuerst die Verkaufsregeln.");
    const title = String(data.title ?? "").trim().slice(0, 140);
    if (title.length < 3) throw new Error("Bitte einen aussagekräftigen Titel angeben.");
    const description = String(data.description ?? "").trim().slice(0, 5000);
    const priceCents = Math.round(Number(data.priceCents));
    const priceError = validatePaidPriceCents(priceCents);
    if (priceError) {
      throw new Error(priceError);
    }
    validateFixedPriceModel(data.priceModel);
    if (data.billingInterval === "monthly") {
      throw new Error("Monatliche Produkt-Abos werden nicht mehr angeboten. Wähle Einmaliger Kauf oder Auktion.");
    }
    if (data.saleType === "auction" && priceCents < 100) {
      throw new Error("Der Startpreis einer Auktion muss mindestens 1,00 € betragen.");
    }
    const extras = listingExtras(data);
    const { data: userRes } = await context.supabase.auth.getUser();
    if (!userRes.user?.email_confirmed_at) throw new Error("Bitte bestätige zuerst deine E-Mail-Adresse.");
    const { profile: plan } = await fetchSellerProfile(context.supabase, context.userId);
    if (!plan) throw new Error("Dein Tarif und deine Shop-Angaben konnten nicht geprüft werden.");
    const activePro = isProActive(!!plan?.is_pro, plan?.pro_expires_at);
    const extraStorageSteps = await fetchExtraStorageSteps(context.supabase, context.userId);
    const usedStorageBytes = await fetchStorageUsedBytes(context.userId);
    validateDigitalFile(data, activePro, usedStorageBytes, extraStorageSteps);
    const { data: existingListing, error: existingListingError } = await context.supabase
      .from("listings")
      .select("status,kind,order_bump_listing_id,sale_type,auction_start_cents,auction_min_increment_cents,auction_ends_at,auction_current_bid_cents,auction_current_bidder_id,auction_sold_at,publish_at")
      .eq("id", data.id)
      .eq("seller_id", context.userId)
      .maybeSingle();
    if (existingListingError) throw new Error("Der Produktstatus konnte nicht geprüft werden.");
    if (!existingListing) throw new Error("Listing nicht gefunden oder keine Berechtigung zum Bearbeiten.");
    if (existingListing.kind !== "digital") {
      throw new Error("Dieses frühere Listing kann nicht bearbeitet werden. CreaHQ unterstützt nur digitale Produkte.");
    }
    const scheduledNow = new Date();
    const publishAtRaw = data.publishAt ? String(data.publishAt) : null;
    const publishAtTs = publishAtRaw ? Date.parse(publishAtRaw) : null;
    if (publishAtRaw && (publishAtTs === null || !Number.isFinite(publishAtTs))) {
      throw new Error("Ungültiges Veröffentlichungsdatum.");
    }
    const normalizedPublishAt = publishAtTs !== null ? new Date(publishAtTs).toISOString() : null;
    const existingPublishAt = (existingListing as { publish_at?: string | null }).publish_at ?? null;
    const existingLive = existingListing.status === "published" && isListingLive(existingPublishAt, scheduledNow);
    const unchangedSchedule =
      normalizedPublishAt !== null &&
      existingPublishAt !== null &&
      Date.parse(existingPublishAt) === Date.parse(normalizedPublishAt);
    if (!unchangedSchedule) {
      const scheduleCheck = canEditScheduledPublish({
        publishAt: normalizedPublishAt,
        now: scheduledNow,
        alreadyLive: existingLive,
      });
      if (!scheduleCheck.ok) throw new Error(scheduleCheck.error ?? "Veröffentlichungsdatum ist ungültig.");
    }
    const auctionFields = resolveListingSaleFields(data, priceCents, existingListing as ListingSaleState);
    const isAuction = auctionFields.sale_type === "auction";
    const effectivePriceCents = isAuction
      ? Number(auctionFields.auction_start_cents ?? priceCents)
      : priceCents;
    const orderBumpListingId = isAuction
      ? null
      : await resolveOrderBumpListing(
          context.supabase,
          context.userId,
          data.orderBumpListingId,
          data.id,
          existingListing.order_bump_listing_id,
        );
    if (existingListing.status !== "published") {
      await ensureShopImprint(context.supabase, context.userId, data.shopImprint);
      const quota = await fetchListingQuota(context.userId, activePro);
      const quotaError = getListingLimitError(quota.activeListings, quota.listingLimit);
      if (quotaError) throw new Error(quotaError);
    }

    const images = (data.images ?? []).filter((url) => /^https:\/\//i.test(url)).slice(0, 8);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("listings")
      .update({
        title,
        description,
        category: String(data.category ?? "").slice(0, 80) || null,
        kind: "digital",
        ...directPublishState(),
        price_cents: effectivePriceCents,
        price_model: "fixed",
        billing_interval: "one_time",
        ...auctionFields,
        ...extras,
        order_bump_listing_id: orderBumpListingId,
        publish_at: normalizedPublishAt,
        shipping_mode: "digital",
        shipping_price_cents: 0,
        shipping_carrier: null,
        processing_time: null,
        cover_url: images[0] ?? null,
        images,
        location: String(data.location ?? "").slice(0, 120) || null,
        condition: String(data.condition ?? "").slice(0, 40) || null,
        stock: data.stock == null ? null : Math.max(0, Math.round(data.stock)),
      })
      .eq("id", data.id)
      .eq("seller_id", context.userId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Listing nicht gefunden oder keine Berechtigung zum Bearbeiten.");
    return { id: row.id, moderation: "approved", note: null };
  });

export const createListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: CreateListingInput) => d)
  .handler(async ({ data, context }): Promise<CreateListingResult> => {
    const { supabase, userId } = context;

    if (data.kind !== "digital") {
      throw new Error("CreaHQ unterstützt derzeit nur digitale Produkte.");
    }
    if (!data.acceptedRules) throw new Error("Bitte akzeptiere zuerst die Verkaufsregeln.");
    const title = String(data.title ?? "").trim().slice(0, 140);
    if (title.length < 3) throw new Error("Bitte einen aussagekräftigen Titel angeben.");
    const description = String(data.description ?? "").trim().slice(0, 5000);
    const priceCents = Math.round(Number(data.priceCents));
    const priceError = validatePaidPriceCents(priceCents);
    if (priceError) {
      throw new Error(priceError);
    }
    validateFixedPriceModel(data.priceModel);
    if (data.billingInterval === "monthly") {
      throw new Error("Monatliche Produkt-Abos werden nicht mehr angeboten. Wähle Einmaliger Kauf oder Auktion.");
    }
    if (data.saleType === "auction" && priceCents < 100) {
      throw new Error("Der Startpreis einer Auktion muss mindestens 1,00 € betragen.");
    }
    const extras = listingExtras(data);
    const createNow = new Date();
    const createPublishAtRaw = data.publishAt ? String(data.publishAt) : null;
    const createPublishAtTs = createPublishAtRaw ? Date.parse(createPublishAtRaw) : null;
    if (createPublishAtRaw && (createPublishAtTs === null || !Number.isFinite(createPublishAtTs))) {
      throw new Error("Ungültiges Veröffentlichungsdatum.");
    }
    const createPublishAt = createPublishAtTs !== null ? new Date(createPublishAtTs).toISOString() : null;
    const createScheduleCheck = validateScheduledPublishAt({ publishAt: createPublishAt, now: createNow });
    if (!createScheduleCheck.ok) throw new Error(createScheduleCheck.error ?? "Veröffentlichungsdatum ist ungültig.");
    const auctionFields = resolveListingSaleFields(data, priceCents);
    const isAuction = auctionFields.sale_type === "auction";
    const orderBumpListingId = isAuction
      ? null
      : await resolveOrderBumpListing(supabase, userId, data.orderBumpListingId);

    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes.user?.email_confirmed_at) {
      throw new Error("E-Mail nicht bestätigt: Bitte bestätige zuerst deine E-Mail-Adresse, dann kannst du verkaufen.");
    }
    const { profile: plan } = await fetchSellerProfile(supabase, userId);
    if (!plan) throw new Error("Dein Tarif und deine Shop-Angaben konnten nicht geprüft werden.");
    await ensureShopImprint(supabase, userId, data.shopImprint);
    const isPro = isProActive(!!plan?.is_pro, plan?.pro_expires_at);
    const extraStorageSteps = await fetchExtraStorageSteps(supabase, userId);
    const usedStorageBytes = await fetchStorageUsedBytes(userId);
    validateDigitalFile(data, isPro, usedStorageBytes, extraStorageSteps);

    const quota = await fetchListingQuota(userId, isPro);
    const quotaError = getListingLimitError(quota.activeListings, quota.listingLimit);
    if (quotaError) throw new Error(quotaError);
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const { count: dailyCount, error: dailyCountError } = await supabase
      .from("listings")
      .select("id", { count: "exact", head: true })
      .eq("seller_id", userId)
      .gte("created_at", dayStart.toISOString());
    if (dailyCountError) throw new Error("Dein Tageslimit konnte nicht geprüft werden.");
    const dailyLimit = getDailyListingLimit(isPro);
    if ((dailyCount ?? 0) >= dailyLimit) {
      throw new Error(`Tageslimit erreicht: Du kannst maximal ${dailyLimit} Produkte pro Kalendertag anlegen.`);
    }

    const moderation_status = "approved";
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: row, error } = await supabaseAdmin
      .from("listings")
      .insert({
        seller_id: userId,
        title,
        description,
        category: String(data.category ?? "").slice(0, 80) || null,
        kind: "digital",
        price_cents: priceCents,
        price_model: "fixed",
        billing_interval: "one_time",
        ...auctionFields,
        ...extras,
        order_bump_listing_id: orderBumpListingId,
        publish_at: createPublishAt,
        shipping_mode: "digital",
        shipping_price_cents: 0,
        shipping_carrier: null,
        processing_time: null,
        cover_url: data.images[0] ?? null,
        images: (data.images ?? []).slice(0, 8),
        location: String(data.location ?? "").slice(0, 120) || null,
        condition: String(data.condition ?? "").slice(0, 40) || null,
        stock: data.stock == null ? null : Math.max(0, Math.round(data.stock)),
        ...directPublishState(),
      })
      .select("id,status,moderation_status")
      .single();

    if (error) {
      const limit = /maximal\s+(\d+)/i.exec(error.message)?.[1];
      if (/limit|daily/i.test(error.message)) {
        throw new Error(`Tageslimit erreicht: Du kannst maximal ${limit ?? "5"} Listings pro Tag anlegen. Morgen geht's weiter!`);
      }
      throw new Error(error.message);
    }

    const { error: roleError } = await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: userId, role: "seller" }, { onConflict: "user_id,role", ignoreDuplicates: true });
    if (roleError) throw new Error("Produkt erstellt, aber die Verkäuferrolle konnte nicht gespeichert werden.");

    const publishReady = row.status === "published" && row.moderation_status === "approved";
    return {
      id: row.id,
      moderation: publishReady ? "approved" : "pending",
      note: publishReady ? null : "Das Produkt ist noch nicht veröffentlicht.",
    };
  });

export type OrderBumpOption = { id: string; title: string; price_cents: number };

export const fetchOrderBumpOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { excludeId?: string }) => ({ excludeId: String(d?.excludeId ?? "") }))
  .handler(async ({ data, context }): Promise<OrderBumpOption[]> => {
    const { data: rows, error } = await context.supabase
      .from("listings")
      .select("id,title,price_cents")
      .eq("seller_id", context.userId)
      .eq("status", "published")
      .eq("moderation_status", "approved")
      .eq("kind", "digital")
      .eq("sale_type", "fixed")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error("Eigene Produkte für die Zusatz-Empfehlung konnten nicht geladen werden.");
    return (rows ?? []).filter((row) => row.id !== data.excludeId);
  });

export const setSellerListingStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; status: "published" | "draft" }) => ({
    id: String(d?.id ?? ""),
    status: d?.status === "draft" ? "draft" as const : "published" as const,
  }))
  .handler(async ({ data, context }) => {
    const { data: listing, error: listingError } = await context.supabase
      .from("listings")
      .select("status,moderation_status,kind,moderation_note,pause_reason,paused_until")
      .eq("id", data.id)
      .eq("seller_id", context.userId)
      .maybeSingle();
    if (listingError) throw new Error("Das Produkt konnte nicht geprüft werden.");
    if (!listing) throw new Error("Produkt nicht gefunden.");
    if (listing.pause_reason === "admin_paused" && listing.paused_until && new Date(listing.paused_until) > new Date()) {
      throw new Error("Dieses Produkt wurde vom Admin pausiert.");
    }
    if (data.status === "published" && listing.kind !== "digital" && listing.kind !== "service") {
      throw new Error("Dieses Angebot kann nicht veröffentlicht werden.");
    }

    if (data.status === "published" && listing.status !== "published") {
      if (listing.moderation_status !== "approved") {
        throw new Error("Dieses Produkt kann erst nach der Moderationsfreigabe veröffentlicht werden.");
      }
      const { profile: plan } = await fetchSellerProfile(context.supabase, context.userId);
      if (!plan) throw new Error("Dein Tarif konnte nicht geprüft werden.");
      const isPro = isProActive(!!plan.is_pro, plan.pro_expires_at);
      const quota = await fetchListingQuota(context.userId, isPro);
      const quotaError = getListingLimitError(quota.activeListings, quota.listingLimit);
      if (quotaError) throw new Error(quotaError);
      const steps = await fetchExtraStorageSteps(context.supabase, context.userId);
      const usedBytes = await fetchStorageUsedBytes(context.userId);
      const quotaBytes = getEffectiveStorageQuotaBytes(isPro, steps);
      if (usedBytes > quotaBytes) {
        throw new Error("Dein Speicher ist über dem Kontingent. Pausiere oder lösche Produkte oder buche ein Speicher-Add-on.");
      }
    }

    const update: Record<string, unknown> = {
      status: data.status,
      moderation_note: data.status === "draft" ? "seller_paused" : null,
    };
    if (data.status === "published") {
      update.pause_reason = null;
      update.lifecycle_reset_at = new Date().toISOString();
    } else if (listing.moderation_note !== "inactivity" && listing.moderation_note !== "storage_limit") {
      update.pause_reason = "seller_paused";
    }

    const { error } = await context.supabase
      .from("listings")
      .update(update as never)
      .eq("id", data.id)
      .eq("seller_id", context.userId);
    if (error && /pause_reason|lifecycle_reset_at/.test(error.message ?? "")) {
      const { error: fallbackError } = await context.supabase
        .from("listings")
        .update({
          status: data.status,
          moderation_note: data.status === "draft" ? "seller_paused" : null,
        })
        .eq("id", data.id)
        .eq("seller_id", context.userId);
      if (fallbackError) throw new Error(fallbackError.message);
      return { ok: true };
    }
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const resendConfirmationEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: userRes } = await context.supabase.auth.getUser();
    const email = userRes.user?.email;
    if (!email) throw new Error("Kein E-Mail-Konto hinterlegt.");
    if (userRes.user?.email_confirmed_at) return { ok: true, already: true };
    const { error } = await context.supabase.auth.resend({ type: "signup", email });
    if (error) throw new Error(error.message);
    return { ok: true, already: false };
  });

export const fetchSellerStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: userRes } = await context.supabase.auth.getUser();
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const [todayResult, sellerProfileResult, salesResult] = await Promise.all([
      context.supabase
        .from("listings")
        .select("id", { count: "exact", head: true })
        .eq("seller_id", context.userId)
        .gte("created_at", today.toISOString()),
      fetchSellerProfile(context.supabase, context.userId),
      context.supabase
        .from("order_items")
        .select("order_id,qty")
        .eq("seller_id", context.userId)
        .gte("created_at", monthStart.toISOString()),
    ]);
    const { count } = todayResult;
    const { profile } = sellerProfileResult;
    const taxStatus = await fetchSellerTaxStatus(context.supabase, context.userId);
    const { data: soldItems, error: salesError } = salesResult;
    if (salesError) throw new Error("Deine Verkäufe für die Gebührenvorschau konnten nicht geladen werden.");
    const orderIds = [...new Set((soldItems ?? []).map((item) => item.order_id))];
    let salesThisMonth = 0;
    if (orderIds.length) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: paidOrders, error: ordersError } = await supabaseAdmin
        .from("orders")
        .select("id")
        .in("id", orderIds)
        .in("status", ["paid", "fulfilled"]);
      if (ordersError) throw new Error("Der Bestellstatus für deine Gebührenvorschau konnte nicht geladen werden.");
      const paidOrderIds = new Set((paidOrders ?? []).map((order) => order.id));
      salesThisMonth = (soldItems ?? []).reduce((total, item) => total + (paidOrderIds.has(item.order_id) ? item.qty : 0), 0);
    }
    const isPro = isProActive(!!profile?.is_pro, profile?.pro_expires_at);
    const quota = await fetchListingQuota(context.userId, isPro);
    const payout = await fetchSellerPayout(context.supabase, context.userId);
    const storageUsedBytes = await fetchStorageUsedBytes(context.userId).catch(() => 0);
    const extraStorageSteps = await fetchExtraStorageSteps(context.supabase, context.userId);
    const effectiveSteps = isPro ? extraStorageSteps : 0;
    return {
      email: userRes.user?.email ?? null,
      emailConfirmed: Boolean(userRes.user?.email_confirmed_at),
      shopImprint: profile?.shop_imprint ?? "",
      todayCount: count ?? 0,
      isPro,
      proExpiresAt: profile?.pro_expires_at ?? null,
      dailyLimit: isPro ? 10 : 5,
      salesThisMonth,
      activeListings: quota.activeListings,
      completedSales: quota.completedSales,
      listingLimit: quota.listingLimit,
      taxStatus: taxStatus.status,
      taxStatusColumnAvailable: taxStatus.columnAvailable,
      storageUsedBytes,
      extraStorageSteps: effectiveSteps,
      storageQuotaBytes: getEffectiveStorageQuotaBytes(isPro, effectiveSteps),
      storageQuotaLabel: getStorageQuotaLabel(isPro, effectiveSteps),
      storageAddonMonthlyCents: getStorageAddonMonthlyCents(effectiveSteps, isPro),
      ...payout,
    };
  });

type StorageAddonState = {
  steps: number;
  subscriptionId: string | null;
  status: string | null;
};

/** Liest Add-on-Schritte und Stripe-Abo tolerant, auch ohne neue Spalten. */
async function fetchStorageAddonState(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<StorageAddonState> {
  const result = await supabase
    .from("profiles")
    .select("extra_storage_steps,storage_addon_stripe_subscription_id,storage_addon_status")
    .eq("id", userId)
    .maybeSingle();
  if (!result.error) {
    const row = (result.data ?? {}) as unknown as Record<string, unknown>;
    return {
      steps: normalizeStorageAddonSteps(row.extra_storage_steps),
      subscriptionId: typeof row.storage_addon_stripe_subscription_id === "string" ? row.storage_addon_stripe_subscription_id : null,
      status: typeof row.storage_addon_status === "string" ? row.storage_addon_status : null,
    };
  }
  const fallback = await supabase
    .from("profiles")
    .select("extra_storage_steps")
    .eq("id", userId)
    .maybeSingle();
  if (fallback.error) return { steps: 0, subscriptionId: null, status: null };
  return {
    steps: normalizeStorageAddonSteps((fallback.data as unknown as Record<string, unknown> | null)?.extra_storage_steps),
    subscriptionId: null,
    status: null,
  };
}

export type UpdateStorageAddonResult = {
  steps: number;
  monthlyCents: number;
  quotaLabel: string;
  quotaBytes: number;
  pausedListingIds: string[];
  activeListings: number;
  /** Gesetzt, wenn der Nutzer zur echten Stripe-Zahlung weitergeleitet werden muss. */
  url?: string;
};

/**
 * Pro-Speicher-Add-on setzen (nur aktive Pro-Konten).
 * - 0 Schritte: kündigt ein laufendes Stripe-Abo und pausiert Produkte über dem Kontingent.
 * - Mehr Schritte ohne Abo: startet einen echten Stripe-Abo-Checkout (+20 GB je 1,00 €/Monat).
 * - Mehr/weniger Schritte mit Abo: ändert die Menge im laufenden Stripe-Abo.
 * Produkte werden bei Bedarf pausiert, nie gelöscht.
 */
export const updateStorageAddon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { steps: number }) => ({ steps: normalizeStorageAddonSteps(d?.steps) }))
  .handler(async ({ data, context }): Promise<UpdateStorageAddonResult> => {
    const { profile: plan } = await fetchSellerProfile(context.supabase, context.userId);
    if (!plan) throw new Error("Dein Tarif konnte nicht geprüft werden.");
    const isPro = isProActive(!!plan.is_pro, plan.pro_expires_at);
    if (!isPro) throw new Error("Das Speicher-Add-on ist nur mit aktivem CreaHQ Pro verfügbar.");
    const state = await fetchStorageAddonState(context.supabase, context.userId);
    const secret = process.env["STRIPE_SECRET_KEY"];

    const baseResult = async (steps: number, pausedListingIds: string[]): Promise<UpdateStorageAddonResult> => {
      const quota = await fetchListingQuota(context.userId, true);
      return {
        steps,
        monthlyCents: getStorageAddonMonthlyCents(steps, true),
        quotaLabel: getStorageQuotaLabel(true, steps),
        quotaBytes: getEffectiveStorageQuotaBytes(true, steps),
        pausedListingIds,
        activeListings: quota.activeListings,
      };
    };

    // Live-Status des laufenden Abos prüfen, damit nie ein zweiter Checkout entsteht.
    let liveSubscription: { id: string; itemId: string | null; status: string } | null = null;
    let lookupFailed = false;
    if (state.subscriptionId && secret) {
      const { default: Stripe } = await import("stripe");
      const stripe = new Stripe(secret);
      try {
        const subscription = await stripe.subscriptions.retrieve(state.subscriptionId);
        liveSubscription = {
          id: subscription.id,
          itemId: subscription.items.data[0]?.id ?? null,
          status: subscription.status,
        };
      } catch (error) {
        const err = error as { code?: string; raw?: { code?: string } } | null;
        const code = err?.code ?? err?.raw?.code;
        if (code === "resource_missing") {
          // Abo existiert nicht mehr bei Stripe: als beendet behandeln.
          liveSubscription = { id: state.subscriptionId, itemId: null, status: "canceled" };
        } else {
          lookupFailed = true;
          console.warn("[storage-addon] Stripe subscription lookup failed", error);
        }
      }
    }

    const changePlan = planStorageAddonChange({
      requestedSteps: data.steps,
      currentSteps: state.steps,
      subscriptionId: state.subscriptionId,
      subscriptionStatus: liveSubscription?.status ?? state.status,
      subscriptionLookupFailed: lookupFailed,
      hasStripeSecret: Boolean(secret),
      pendingCheckout: !state.subscriptionId && state.status === "pending",
    });
    if (changePlan.action === "blocked") throw new Error(changePlan.message);
    if (changePlan.action === "noop") return baseResult(state.steps, []);

    if (changePlan.action === "cancel") {
      if (liveSubscription && !isStripeSubscriptionEnded(liveSubscription.status) && secret) {
        const { default: Stripe } = await import("stripe");
        const stripe = new Stripe(secret);
        try {
          await stripe.subscriptions.cancel(liveSubscription.id);
        } catch (error) {
          console.warn("[storage-addon] Stripe subscription cancel failed", error);
          throw new Error("Das Speicher-Add-on konnte bei Stripe nicht gekündigt werden. Bitte versuche es erneut.");
        }
      }
      const { error } = await context.supabase
        .from("profiles")
        .update({
          extra_storage_steps: 0,
          storage_addon_status: "canceled",
          storage_addon_stripe_subscription_id: null,
        } as never)
        .eq("id", context.userId);
      if (error && !/storage_addon|extra_storage_steps/.test(error.message ?? "")) {
        throw new Error("Das Speicher-Add-on konnte nicht gespeichert werden.");
      }
      const paused = await pauseListingsOverStorageQuota(context.userId, true, 0);
      return baseResult(0, paused);
    }

    if (changePlan.action === "update") {
      const itemId = liveSubscription?.itemId ?? null;
      if (!itemId || !secret) {
        throw new Error("Dein Speicher-Add-on konnte bei Stripe nicht geändert werden. Bitte versuche es erneut.");
      }
      const { default: Stripe } = await import("stripe");
      const stripe = new Stripe(secret);
      let updated: import("stripe").Stripe.Subscription;
      try {
        // Mengenänderung im laufenden Abo: kein zweiter Checkout, keine Sofort-Rechnung.
        updated = await stripe.subscriptions.update(changePlan.subscriptionId, {
          items: [{ id: itemId, quantity: changePlan.steps }],
          proration_behavior: "create_prorations",
          metadata: { addon_steps: String(changePlan.steps) },
        });
      } catch (error) {
        console.warn("[storage-addon] Stripe subscription update failed", error);
        throw new Error("Die Menge des Speicher-Add-ons konnte bei Stripe nicht geändert werden. Bitte versuche es erneut.");
      }
      const updatedItem = updated.items.data[0];
      const entitlement = storageAddonEntitlement({
        status: updated.status,
        requestedSteps: changePlan.steps,
        pricePerStepCents: updatedItem?.price?.unit_amount ?? undefined,
        currency: updatedItem?.price?.currency ?? null,
      });
      const { error } = await context.supabase
        .from("profiles")
        .update(
          {
            extra_storage_steps: entitlement.entitledSteps,
            storage_addon_status: updated.status,
          } as never,
        )
        .eq("id", context.userId);
      if (error && !/storage_addon|extra_storage_steps/.test(error.message ?? "")) {
        throw new Error("Das Speicher-Add-on konnte nicht gespeichert werden.");
      }
      const paused = entitlement.shouldPauseOverQuota
        ? await pauseListingsOverStorageQuota(context.userId, true, entitlement.entitledSteps)
        : [];
      return baseResult(entitlement.entitledSteps, paused);
    }

    // Neues Add-on oder beendetes Abo: echter Stripe-Abo-Checkout über den Server.
    if (!secret) {
      throw new Error("Zahlungen sind wegen Wartungsarbeiten vorübergehend nicht verfügbar.");
    }
    const { getRequest } = await import("@tanstack/react-start/server");
    const { trustedCheckoutOrigin } = await import("@/lib/security-rules");
    let origin: string;
    try {
      origin = trustedCheckoutOrigin(getRequest().url);
    } catch {
      throw new Error("Der Bezahlvorgang konnte nicht sicher gestartet werden.");
    }
    const { default: Stripe } = await import("stripe");
    const stripe = new Stripe(secret);
    const metadata = {
      storage_addon_user_id: context.userId,
      addon_steps: String(data.steps),
    };
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      client_reference_id: context.userId,
      metadata,
      subscription_data: { metadata },
      line_items: [
        {
          quantity: data.steps,
          price_data: {
            currency: "eur",
            unit_amount: STORAGE_ADDON_PRICE_CENTS_PER_STEP,
            recurring: { interval: "month" },
            product_data: {
              name: `CreaHQ Pro-Speicher · +${STORAGE_ADDON_STEP_GB} GB pro Schritt`,
              description: "Zusatzspeicher nur mit aktivem CreaHQ Pro. Kein Käuferschutz auf das Add-on.",
            },
          },
        },
      ],
      success_url: `${origin}/pro?addon=success`,
      cancel_url: `${origin}/pro?addon=cancelled`,
    });
    if (!session.url) throw new Error("Stripe hat keine Checkout-URL zurückgegeben.");
    const { error } = await context.supabase
      .from("profiles")
      .update({
        storage_addon_status: "pending",
        storage_addon_stripe_subscription_id: null,
      } as never)
      .eq("id", context.userId);
    if (error && !/storage_addon/.test(error.message ?? "")) {
      throw new Error("Das Speicher-Add-on konnte nicht vorbereitet werden.");
    }
    return { ...(await baseResult(state.steps, [])), url: session.url };
  });

/** "Behalten / Reaktivieren": setzt den Inaktivitäts-Timer nach bewusster Bestätigung zurück. */
export const keepListingActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => ({ id: String(d?.id ?? "") }))
  .handler(async ({ data, context }) => {
    const { data: listing, error } = await context.supabase
      .from("listings")
      .select("id,status,moderation_status,kind")
      .eq("id", data.id)
      .eq("seller_id", context.userId)
      .maybeSingle();
    if (error) throw new Error("Das Produkt konnte nicht geprüft werden.");
    if (!listing) throw new Error("Produkt nicht gefunden.");
    if (listing.kind !== "digital" && listing.kind !== "service") throw new Error("Dieses Angebot kann nicht reaktiviert werden.");
    if (listing.moderation_status !== "approved") {
      throw new Error("Dieses Produkt muss zuerst freigegeben werden, bevor es aktiv bleibt.");
    }
    const { profile: plan } = await fetchSellerProfile(context.supabase, context.userId);
    if (!plan) throw new Error("Dein Tarif konnte nicht geprüft werden.");
    const isPro = isProActive(!!plan.is_pro, plan.pro_expires_at);
    const steps = await fetchExtraStorageSteps(context.supabase, context.userId);
    const usedBytes = await fetchStorageUsedBytes(context.userId);
    if (usedBytes > getEffectiveStorageQuotaBytes(isPro, steps)) {
      throw new Error("Dein Speicher ist über dem Kontingent. Pausiere oder lösche Produkte oder buche ein Speicher-Add-on.");
    }
    if (listing.status !== "published") {
      const quota = await fetchListingQuota(context.userId, isPro);
      const quotaError = getListingLimitError(quota.activeListings, quota.listingLimit);
      if (quotaError) throw new Error(quotaError);
    }
    const now = new Date().toISOString();
    const update: Record<string, unknown> = {
      status: "published",
      moderation_note: null,
      pause_reason: null,
      lifecycle_reset_at: now,
    };
    const { error: updateError } = await context.supabase
      .from("listings")
      .update(update as never)
      .eq("id", data.id)
      .eq("seller_id", context.userId);
    if (updateError && /pause_reason|lifecycle_reset_at/.test(updateError.message ?? "")) {
      const { error: fallbackError } = await context.supabase
        .from("listings")
        .update({ status: "published", moderation_note: null })
        .eq("id", data.id)
        .eq("seller_id", context.userId);
      if (fallbackError) throw new Error(fallbackError.message);
      return { ok: true, status: "published" as const, lifecycleResetAt: now };
    }
    if (updateError) throw new Error(updateError.message);
    return { ok: true, status: "published" as const, lifecycleResetAt: now };
  });

export const registerListingFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { listingId: string; path: string; fileName: string }) => ({
    listingId: String(d?.listingId ?? ""),
    path: String(d?.path ?? ""),
    fileName: String(d?.fileName ?? "").slice(0, 255),
  }))
  .handler(async ({ data, context }): Promise<{ sizeBytes: number }> => {
    const prefix = `${context.userId}/${data.listingId}/`;
    if (!data.path.startsWith(prefix) || data.path.includes("..")) throw new Error("Ungültiger Dateipfad.");
    const { data: listing, error: listingError } = await context.supabase
      .from("listings")
      .select("id,kind")
      .eq("id", data.listingId)
      .eq("seller_id", context.userId)
      .maybeSingle();
    if (listingError) throw new Error("Das Listing konnte nicht geprüft werden.");
    if (!listing || listing.kind !== "digital") throw new Error("Produkt nicht gefunden.");
    const { data: plan, error: planError } = await context.supabase
      .from("profiles")
      .select("is_pro,pro_expires_at")
      .eq("id", context.userId)
      .maybeSingle();
    if (planError || !plan) throw new Error("Dein Tarif konnte nicht geprüft werden.");
    const isPro = isProActive(!!plan?.is_pro, plan?.pro_expires_at);
    const extraStorageSteps = await fetchExtraStorageSteps(context.supabase, context.userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const objectName = data.path.slice(prefix.length);
    const { data: objects, error: listError } = await supabaseAdmin.storage
      .from("listing-files")
      .list(`${context.userId}/${data.listingId}`, { search: objectName, limit: 10 });
    const object = (objects ?? []).find((o) => o.name === objectName);
    if (listError || !object) throw new Error("Die hochgeladene Datei wurde nicht gefunden.");
    const meta = (object.metadata ?? {}) as Record<string, unknown>;
    const sizeBytes = Number(meta["size"]);
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) {
      throw new Error("Die hochgeladene Datei ist leer oder ungültig.");
    }

    const { data: existingFiles, error: existingFilesError } = await supabaseAdmin
      .from("listing_files")
      .select("size_bytes")
      .eq("seller_id", context.userId);
    if (existingFilesError) {
      await supabaseAdmin.storage.from("listing-files").remove([data.path]);
      throw new Error("Dein Speicherverbrauch konnte nicht geprüft werden.");
    }

    try {
      validateDigitalFile(
        { kind: "digital", downloadFileName: data.fileName, downloadFileSize: sizeBytes } as CreateListingInput,
        isPro,
        0,
        extraStorageSteps,
      );
      const usedBytes = sumFileSizes((existingFiles ?? []).map((file) => file.size_bytes));
      const totalError = getStorageQuotaError(usedBytes, sizeBytes, isPro, extraStorageSteps);
      if (totalError) throw new Error(totalError);
    } catch (error) {
      await supabaseAdmin.storage.from("listing-files").remove([data.path]);
      throw error;
    }

    const { error } = await supabaseAdmin.from("listing_files").insert({
      listing_id: data.listingId,
      seller_id: context.userId,
      file_path: data.path,
      file_name: data.fileName,
      size_bytes: sizeBytes,
    });
    if (error) throw new Error("Datei konnte nicht gespeichert werden.");
    return { sizeBytes };
  });

export type SellerPayoutStatus = {
  payoutEnabled: boolean;
  payoutName: string;
  payoutAddress: string;
  payoutIban: string;
  payoutStripeAccount: string;
};

async function fetchSellerPayout(supabase: SupabaseClient<Database>, userId: string): Promise<SellerPayoutStatus> {
  const empty: SellerPayoutStatus = {
    payoutEnabled: false,
    payoutName: "",
    payoutAddress: "",
    payoutIban: "",
    payoutStripeAccount: "",
  };
  const result = await supabase
    .from("profiles")
    .select("payout_enabled,payout_name,payout_address,payout_iban,payout_stripe_account")
    .eq("id", userId)
    .maybeSingle();
  if (result.error) return empty;
  const row = (result.data ?? {}) as unknown as Record<string, unknown>;
  return {
    payoutEnabled: row.payout_enabled === true,
    payoutName: typeof row.payout_name === "string" ? row.payout_name : "",
    payoutAddress: typeof row.payout_address === "string" ? row.payout_address : "",
    payoutIban: typeof row.payout_iban === "string" ? row.payout_iban : "",
    payoutStripeAccount: typeof row.payout_stripe_account === "string" ? row.payout_stripe_account : "",
  };
}

export const fetchSellerPayoutStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SellerPayoutStatus> => {
    return fetchSellerPayout(context.supabase, context.userId);
  });

/** Auszahlung aktivieren: erst hier werden Name, Anschrift und IBAN/Stripe Connect abgefragt. */
export const saveSellerPayoutDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    name?: unknown;
    address?: unknown;
    iban?: unknown;
    stripeAccount?: unknown;
    adultConfirmed?: unknown;
  }) => ({
    name: String(d?.name ?? "").trim().slice(0, 200),
    address: String(d?.address ?? "").trim().slice(0, 500),
    iban: String(d?.iban ?? "").trim().replace(/\s+/g, "").toUpperCase().slice(0, 40),
    stripeAccount: String(d?.stripeAccount ?? "").trim().slice(0, 120),
    adultConfirmed: d?.adultConfirmed === true,
  }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    if (data.name.length < 2) throw new Error("Bitte gib deinen Namen für die Auszahlung an.");
    if (data.address.length < 5) throw new Error("Bitte gib deine Anschrift für die Auszahlung an.");
    const ibanValid = /^[A-Z]{2}[0-9A-Z]{13,32}$/.test(data.iban);
    const stripeValid = /^acct_[A-Za-z0-9]{6,}$/.test(data.stripeAccount);
    if (!ibanValid && !stripeValid) {
      throw new Error("Bitte gib eine gültige IBAN oder eine Stripe-Connect-Konto-ID (acct_…) an.");
    }
    const { data: profile, error: profileError } = await context.supabase
      .from("profiles")
      .select("seller_adult_confirmed_at")
      .eq("id", context.userId)
      .maybeSingle();
    if (profileError) throw new Error("Dein Kontostatus konnte nicht geprüft werden.");
    if (!profile?.seller_adult_confirmed_at && !data.adultConfirmed) {
      throw new Error("Bitte bestätige, dass du mindestens 18 Jahre alt bist oder eine Einwilligung deiner Erziehungsberechtigten vorliegt.");
    }
    const now = new Date().toISOString();
    const { error } = await context.supabase
      .from("profiles")
      .update({
        payout_name: data.name,
        payout_address: data.address,
        payout_iban: ibanValid ? data.iban : null,
        payout_stripe_account: stripeValid ? data.stripeAccount : null,
        payout_enabled: true,
        payout_activated_at: now,
        ...(profile?.seller_adult_confirmed_at ? {} : { seller_adult_confirmed_at: now }),
      } as never)
      .eq("id", context.userId);
    if (error) {
      if (error.code === "42703" || error.code === "PGRST204") {
        throw new Error("Die Datenbankmigration für Auszahlungsdaten fehlt noch. Bitte führe die neueste Migration aus.");
      }
      throw new Error("Deine Auszahlungsdaten konnten nicht gespeichert werden.");
    }
    return { ok: true };
  });

/** Eigenes Produkt löschen und verwaiste Storage-Dateien sofort entfernen. */
export const deleteListingOwn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => ({ id: String(d?.id ?? "") }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const { data: listing, error: listingError } = await context.supabase
      .from("listings")
      .select("id,seller_id")
      .eq("id", data.id)
      .eq("seller_id", context.userId)
      .maybeSingle();
    if (listingError) throw new Error("Produkt konnte nicht geprüft werden.");
    if (!listing) throw new Error("Produkt nicht gefunden.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: files } = await supabaseAdmin
      .from("listing_files")
      .select("file_path")
      .eq("listing_id", data.id)
      .eq("seller_id", context.userId);
    const paths = (files ?? []).map((file) => file.file_path).filter(Boolean);
    if (paths.length) {
      const { error: removeError } = await supabaseAdmin.storage.from("listing-files").remove(paths);
      if (removeError) console.warn("Listing storage cleanup failed.", removeError);
    }
    const { error } = await supabaseAdmin
      .from("listings")
      .delete()
      .eq("id", data.id)
      .eq("seller_id", context.userId);
    if (error) throw new Error("Produkt konnte nicht gelöscht werden.");
    return { ok: true };
  });

/** Einzelne Produktdatei entfernen (z. B. beim Ersetzen) und Storage sofort bereinigen. */
export const removeListingFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { fileId: string }) => ({ fileId: String(d?.fileId ?? "") }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const { data: file, error: fileError } = await context.supabase
      .from("listing_files")
      .select("id,listing_id,seller_id,file_path")
      .eq("id", data.fileId)
      .eq("seller_id", context.userId)
      .maybeSingle();
    if (fileError) throw new Error("Datei konnte nicht geprüft werden.");
    if (!file) throw new Error("Datei nicht gefunden.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: sold } = await supabaseAdmin
      .from("order_items")
      .select("id")
      .eq("listing_id", file.listing_id)
      .limit(1);
    if (sold && sold.length > 0) {
      throw new Error("Bereits verkaufte Dateien bleiben zum Käuferschutz erhalten.");
    }
    const { error: removeError } = await supabaseAdmin.storage
      .from("listing-files")
      .remove([file.file_path]);
    if (removeError) throw new Error("Die Datei im Speicher konnte nicht entfernt werden.");
    const { error: deleteError } = await supabaseAdmin
      .from("listing_files")
      .delete()
      .eq("id", file.id)
      .eq("seller_id", context.userId);
    if (deleteError) throw new Error("Der Dateieintrag konnte nicht entfernt werden.");
    return { ok: true };
  });

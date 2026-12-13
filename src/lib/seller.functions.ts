import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { validatePhysicalShipping } from "@/lib/shipping";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isProActive } from "@/lib/shopTheme";
import { validateMonthlyPriceCents, validatePaidPriceCents } from "@/lib/launch-rules";
import {
  getFileSizeLimitBytes,
  getFileSizeLimitMessage,
  getDailyListingLimit,
  getListingLimit,
  getListingLimitError,
} from "@/lib/listing-limits";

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

async function ensureShopImprint(
  supabase: SupabaseClient<Database>,
  userId: string,
  submittedImprint: string | undefined,
) {
  const { profile, shopImprintColumnAvailable } = await fetchSellerProfile(supabase, userId);
  if (!profile) throw new Error("Deine Shop-Angaben konnten nicht geprüft werden.");
  if (profile.shop_imprint?.trim()) return;

  const shopImprint = String(submittedImprint ?? "").trim();
  if (!shopImprint) throw new Error(SHOP_IMPRINT_REQUIRED_MESSAGE);
  if (shopImprint.length > 2000) throw new Error("Die rechtlichen Angaben dürfen höchstens 2.000 Zeichen enthalten.");
  if (!shopImprintColumnAvailable) throw new Error(SHOP_IMPRINT_SCHEMA_MESSAGE);

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ shop_imprint: shopImprint })
    .eq("id", userId);
  if (updateError) {
    if (isMissingShopImprintColumn(updateError)) throw new Error(SHOP_IMPRINT_SCHEMA_MESSAGE);
    throw new Error("Die rechtlichen Shop-Angaben konnten nicht gespeichert werden.");
  }
}

const ALLOWED = new Set(["zip","rar","7z","stl","obj","blend","pdf","png","jpg","jpeg","svg","mp3","wav","midi","epub"]);
const BLOCKED = new Set(["exe","bat","cmd","msi","vbs","js","sh","php"]);

function validateDigitalFile(input: CreateListingInput, isPro: boolean) {
  if (input.kind !== "digital") return;
  const files = input.downloadFiles ?? (input.downloadFileName ? [{ name: input.downloadFileName, size: input.downloadFileSize ?? 0 }] : []);
  const limit = getFileSizeLimitBytes(isPro);
  for (const file of files) {
    const extension = file.name.toLowerCase().split(".").pop() ?? "";
    if (BLOCKED.has(extension)) throw new Error("Gefährliche ausführbare Dateien sind nicht erlaubt.");
    if (!ALLOWED.has(extension)) throw new Error("Dieser Dateityp ist für digitale Produkte nicht erlaubt.");
    const size = Math.max(0, Number(file.size) || 0);
    if (size > limit) throw new Error(getFileSizeLimitMessage(isPro));
  }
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
    const { data: listing, error } = await context.supabase
      .from("listings")
      .select("id,title,description,category,kind,price_cents,price_model,billing_interval,shipping_mode,shipping_price_cents,location,condition,stock,images,shipping_carrier,processing_time")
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
    return { ...listing, files: files ?? [], has_download: (files?.length ?? 0) > 0 } as EditableListing;
  });

export const updateListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: CreateListingInput & { id: string }) => ({ ...d, id: String(d.id) }))
  .handler(async ({ data, context }): Promise<CreateListingResult> => {
    if (!data.acceptedRules) throw new Error("Bitte akzeptiere zuerst die Verkaufsregeln.");
    const title = String(data.title ?? "").trim().slice(0, 140);
    if (title.length < 3) throw new Error("Bitte einen aussagekräftigen Titel angeben.");
    const description = String(data.description ?? "").trim().slice(0, 5000);
    const priceCents = Math.round(Number(data.priceCents));
    const priceError = validatePaidPriceCents(priceCents);
    if (priceError) {
      throw new Error(priceError);
    }
    if (!["fixed", "pwyw"].includes(data.priceModel) || !["one_time", "monthly"].includes(data.billingInterval)) {
      throw new Error("Ungültiges Preismodell.");
    }
    if (data.billingInterval === "monthly") {
      const monthlyPriceError = validateMonthlyPriceCents(priceCents);
      if (monthlyPriceError) throw new Error(monthlyPriceError);
      if (data.kind !== "digital") throw new Error("Monatsabos sind nur für digitale Produkte verfügbar.");
    }
    const { data: userRes } = await context.supabase.auth.getUser();
    if (!userRes.user?.email_confirmed_at) throw new Error("Bitte bestätige zuerst deine E-Mail-Adresse.");
    const { profile: plan } = await fetchSellerProfile(context.supabase, context.userId);
    if (!plan) throw new Error("Dein Tarif und deine Shop-Angaben konnten nicht geprüft werden.");
    validateDigitalFile(data, isProActive(!!plan?.is_pro, plan?.pro_expires_at));
    const { data: existingListing, error: existingListingError } = await context.supabase
      .from("listings")
      .select("status")
      .eq("id", data.id)
      .eq("seller_id", context.userId)
      .maybeSingle();
    if (existingListingError) throw new Error("Der Produktstatus konnte nicht geprüft werden.");
    if (!existingListing) throw new Error("Listing nicht gefunden oder keine Berechtigung zum Bearbeiten.");
    if (existingListing.status !== "published") {
      if (!plan.shop_imprint?.trim()) {
        await ensureShopImprint(context.supabase, context.userId, data.shopImprint);
      }
      const activePro = isProActive(!!plan?.is_pro, plan?.pro_expires_at);
      const quota = await fetchListingQuota(context.userId, activePro);
      const quotaError = getListingLimitError(quota.activeListings, quota.listingLimit);
      if (quotaError) throw new Error(quotaError);
    }

    let shipping: ReturnType<typeof validatePhysicalShipping> | null = null;
    if (data.kind === "service") {
      const { data: setting, error } = await context.supabase.from("platform_settings").select("physical_enabled").eq("id", 1).maybeSingle();
      if (error) throw new Error("Verkaufsfreigabe konnte nicht geprüft werden.");
      shipping = validatePhysicalShipping(setting?.physical_enabled === true, data);
    }

    const images = (data.images ?? []).filter((url) => /^https:\/\//i.test(url)).slice(0, 8);
    const { data: row, error } = await context.supabase
      .from("listings")
      .update({
        title,
        description,
        category: String(data.category ?? "").slice(0, 80) || null,
        kind: data.kind,
        status: "published",
        moderation_status: "approved",
        moderation_note: null,
        price_cents: priceCents,
        price_model: data.priceModel,
        billing_interval: data.billingInterval,
        shipping_mode: data.kind === "digital" ? "digital" : data.shippingMode === "extra" ? "extra" : "included",
        shipping_price_cents: data.kind === "digital" ? 0 : Math.max(0, Math.round(Number(data.shippingPriceCents) || 0)),
        shipping_carrier: shipping?.shippingCarrier ?? null,
        processing_time: shipping?.processingTime ?? null,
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

    if (!data.acceptedRules) throw new Error("Bitte akzeptiere zuerst die Verkaufsregeln.");
    const title = String(data.title ?? "").trim().slice(0, 140);
    if (title.length < 3) throw new Error("Bitte einen aussagekräftigen Titel angeben.");
    const description = String(data.description ?? "").trim().slice(0, 5000);
    const priceCents = Math.round(Number(data.priceCents));
    const priceError = validatePaidPriceCents(priceCents);
    if (priceError) {
      throw new Error(priceError);
    }
    if (!["fixed", "pwyw"].includes(data.priceModel) || !["one_time", "monthly"].includes(data.billingInterval)) {
      throw new Error("Ungültiges Preismodell.");
    }
    if (data.billingInterval === "monthly") {
      const monthlyPriceError = validateMonthlyPriceCents(priceCents);
      if (monthlyPriceError) throw new Error(monthlyPriceError);
      if (data.kind !== "digital") throw new Error("Monatsabos sind nur für digitale Produkte verfügbar.");
    }

    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes.user?.email_confirmed_at) {
      throw new Error("E-Mail nicht bestätigt: Bitte bestätige zuerst deine E-Mail-Adresse, dann kannst du verkaufen.");
    }
    const { profile: plan } = await fetchSellerProfile(supabase, userId);
    if (!plan) throw new Error("Dein Tarif und deine Shop-Angaben konnten nicht geprüft werden.");
    await ensureShopImprint(supabase, userId, data.shopImprint);
    const isPro = isProActive(!!plan?.is_pro, plan?.pro_expires_at);
    validateDigitalFile(data, isPro);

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

    let shipping: ReturnType<typeof validatePhysicalShipping> | null = null;
    if (data.kind === "service") {
      const { data: setting, error: settingError } = await supabase.from("platform_settings").select("physical_enabled").eq("id", 1).maybeSingle();
      if (settingError) throw new Error("Verkaufsfreigabe konnte nicht geprüft werden.");
      shipping = validatePhysicalShipping(setting?.physical_enabled === true, data);
    } else if (data.kind !== "digital") throw new Error("Ungültige Produktart.");
    const moderation_status = "approved";

    const kind = data.kind === "service" ? "service" : "digital";
    const { data: row, error } = await supabase
      .from("listings")
      .insert({
        seller_id: userId,
        title,
        description,
        category: String(data.category ?? "").slice(0, 80) || null,
        kind,
        price_cents: priceCents,
        price_model: data.priceModel,
        billing_interval: data.billingInterval,
        shipping_mode: kind === "digital" ? "digital" : data.shippingMode === "extra" ? "extra" : "included",
        shipping_price_cents: kind === "digital" ? 0 : Math.max(0, Math.round(Number(data.shippingPriceCents) || 0)),
        shipping_carrier: shipping?.shippingCarrier ?? null,
        processing_time: shipping?.processingTime ?? null,
        cover_url: data.images[0] ?? null,
        images: (data.images ?? []).slice(0, 8),
        location: String(data.location ?? "").slice(0, 120) || null,
        condition: String(data.condition ?? "").slice(0, 40) || null,
        stock: data.stock == null ? null : Math.max(0, Math.round(data.stock)),
        status: "published",
        moderation_status,
        moderation_note: null,
      })
      .select("id")
      .single();

    if (error) {
      const limit = /maximal\s+(\d+)/i.exec(error.message)?.[1];
      if (/limit|daily/i.test(error.message)) {
        throw new Error(`Tageslimit erreicht: Du kannst maximal ${limit ?? "5"} Listings pro Tag anlegen. Morgen geht's weiter!`);
      }
      throw new Error(error.message);
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: roleError } = await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: userId, role: "seller" }, { onConflict: "user_id,role", ignoreDuplicates: true });
    if (roleError) throw new Error("Produkt erstellt, aber die Verkäuferrolle konnte nicht gespeichert werden.");

    return { id: row.id, moderation: moderation_status, note: null };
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
      .select("status,moderation_status")
      .eq("id", data.id)
      .eq("seller_id", context.userId)
      .maybeSingle();
    if (listingError) throw new Error("Das Produkt konnte nicht geprüft werden.");
    if (!listing) throw new Error("Produkt nicht gefunden.");

    if (data.status === "published" && listing.status !== "published") {
      if (listing.moderation_status !== "approved") {
        throw new Error("Dieses Produkt kann erst nach der Moderationsfreigabe veröffentlicht werden.");
      }
      const { profile: plan, shopImprintColumnAvailable } = await fetchSellerProfile(context.supabase, context.userId);
      if (!plan) throw new Error("Dein Tarif konnte nicht geprüft werden.");
      if (!shopImprintColumnAvailable) throw new Error(SHOP_IMPRINT_SCHEMA_MESSAGE);
      if (!plan.shop_imprint?.trim()) {
        throw new Error(`${SHOP_IMPRINT_REQUIRED_MESSAGE} Ergänze sie in den Einstellungen oder beim Anlegen eines Listings.`);
      }
      const quota = await fetchListingQuota(context.userId, isProActive(!!plan.is_pro, plan.pro_expires_at));
      const quotaError = getListingLimitError(quota.activeListings, quota.listingLimit);
      if (quotaError) throw new Error(quotaError);
    }

    const { error } = await context.supabase
      .from("listings")
      .update({
        status: data.status,
        moderation_note: data.status === "draft" ? "seller_paused" : null,
      })
      .eq("id", data.id)
      .eq("seller_id", context.userId);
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
    return {
      email: userRes.user?.email ?? null,
      emailConfirmed: Boolean(userRes.user?.email_confirmed_at),
      shopImprint: profile?.shop_imprint ?? "",
      todayCount: count ?? 0,
      isPro,
      dailyLimit: isPro ? 10 : 5,
      salesThisMonth,
      activeListings: quota.activeListings,
      completedSales: quota.completedSales,
      listingLimit: quota.listingLimit,
    };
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

    try {
      validateDigitalFile(
        { kind: "digital", downloadFileName: data.fileName, downloadFileSize: sizeBytes } as CreateListingInput,
        isPro,
      );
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

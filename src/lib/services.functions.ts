import { createServerFn } from "@tanstack/react-start";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { directPublishState } from "@/lib/visibility-rules";
import { isProActive } from "@/lib/shopTheme";
import { getDailyListingLimit, getListingLimit, getListingLimitError, getStorageQuotaError } from "@/lib/listing-limits";
import {
  canCompleteService,
  canDeliverService,
  canRequestServiceRevision,
  canSubmitServiceBrief,
  missingRequiredBriefAnswers,
  serviceOrderDueAt,
  serviceOrderViewerRole,
  validateServicePackages,
  validateServiceRequirements,
  type ServiceOrderStatus,
  type ServicePackageInput,
  type ServiceRequirementInput,
  type ServiceRequirementSnapshot,
  type ServiceTier,
} from "@/lib/service-rules";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TIERS: ServiceTier[] = ["basic", "standard", "premium"];
const BLOCKED_EXTENSIONS = new Set(["exe", "bat", "cmd", "msi", "vbs", "js", "sh", "php", "com", "scr"]);
const MAX_DELIVERY_FILE_BYTES = 1024 * 1024 * 1024;

function publicDb() {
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

function cleanText(value: unknown, max: number) {
  return String(value ?? "").trim().slice(0, max);
}

function validUuid(value: string) {
  return UUID_RE.test(value);
}

async function adminDb() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function activeProfile(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase
    .from("profiles")
    .select("banned,suspended_until,is_pro,pro_expires_at,extra_storage_steps,seller_adult_confirmed_at")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error("Dein Kontostatus konnte nicht geprüft werden.");
  if (!data || data.banned || (data.suspended_until && new Date(data.suspended_until) > new Date())) {
    throw new Error("Dein Konto ist derzeit pausiert oder gesperrt.");
  }
  return data;
}

export type ServicePackage = {
  id: string;
  listing_id: string;
  tier: ServiceTier;
  name: string;
  description: string;
  price_cents: number;
  delivery_days: number;
  revisions: number;
};

export type ServiceRequirement = {
  id: string;
  listing_id: string;
  question: string;
  required: boolean;
  position: number;
};

export type ServiceOffer = {
  packages: ServicePackage[];
  requirements: ServiceRequirement[];
};

export const fetchServiceOffer = createServerFn({ method: "GET" })
  .inputValidator((d: { listingId: string }) => ({ listingId: String(d?.listingId ?? "") }))
  .handler(async ({ data }): Promise<ServiceOffer> => {
    if (!validUuid(data.listingId)) return { packages: [], requirements: [] };
    const db = publicDb();
    const [packagesResult, requirementsResult] = await Promise.all([
      db.from("listing_packages")
        .select("id,listing_id,tier,name,description,price_cents,delivery_days,revisions")
        .eq("listing_id", data.listingId)
        .eq("is_active", true),
      db.from("listing_requirements")
        .select("id,listing_id,question,required,position")
        .eq("listing_id", data.listingId)
        .order("position", { ascending: true }),
    ]);
    if (packagesResult.error) throw new Error("Die Service-Pakete konnten nicht geladen werden.");
    if (requirementsResult.error) throw new Error("Das Briefing konnte nicht geladen werden.");
    const packages = (packagesResult.data ?? []) as ServicePackage[];
    packages.sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier));
    return { packages, requirements: requirementsResult.data ?? [] };
  });

export type EditableServiceListing = {
  id: string;
  title: string;
  description: string;
  category: string;
  images: string[];
  packages: ServicePackage[];
  requirements: ServiceRequirement[];
};

export const fetchServiceListingForEdit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => ({ id: String(d?.id ?? "") }))
  .handler(async ({ data, context }): Promise<EditableServiceListing | null> => {
    if (!validUuid(data.id)) return null;
    const { data: listing, error } = await context.supabase
      .from("listings")
      .select("id,title,description,category,images")
      .eq("id", data.id)
      .eq("seller_id", context.userId)
      .eq("kind", "service")
      .maybeSingle();
    if (error) throw new Error("Das Service-Angebot konnte nicht geladen werden.");
    if (!listing) return null;
    const offer = await fetchServiceOfferForOwner(context.supabase, data.id);
    return {
      id: listing.id,
      title: listing.title,
      description: listing.description ?? "",
      category: listing.category ?? "",
      images: listing.images ?? [],
      ...offer,
    };
  });

async function fetchServiceOfferForOwner(supabase: SupabaseClient<Database>, listingId: string): Promise<ServiceOffer> {
  const [packagesResult, requirementsResult] = await Promise.all([
    supabase.from("listing_packages")
      .select("id,listing_id,tier,name,description,price_cents,delivery_days,revisions")
      .eq("listing_id", listingId)
      .eq("is_active", true),
    supabase.from("listing_requirements")
      .select("id,listing_id,question,required,position")
      .eq("listing_id", listingId)
      .order("position", { ascending: true }),
  ]);
  if (packagesResult.error || requirementsResult.error) throw new Error("Pakete und Briefing konnten nicht geladen werden.");
  const packages = (packagesResult.data ?? []) as ServicePackage[];
  packages.sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier));
  return { packages, requirements: requirementsResult.data ?? [] };
}

export type SaveServiceListingInput = {
  id?: string | null;
  title: string;
  description: string;
  category: string;
  images: string[];
  packages: ServicePackageInput[];
  requirements: ServiceRequirementInput[];
  acceptedRules: boolean;
  adultConfirmed: boolean;
  shopImprint?: string;
};

export const saveServiceListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: SaveServiceListingInput) => ({
    id: d?.id ? String(d.id) : null,
    title: cleanText(d?.title, 140),
    description: cleanText(d?.description, 5000),
    category: cleanText(d?.category, 80),
    images: (Array.isArray(d?.images) ? d.images : []).filter((url) => /^https:\/\//i.test(String(url))).slice(0, 8).map(String),
    packages: (Array.isArray(d?.packages) ? d.packages : []).slice(0, 3).map((pkg) => ({
      tier: (TIERS.includes(pkg.tier) ? pkg.tier : "basic") as ServiceTier,
      name: cleanText(pkg.name, 60),
      description: cleanText(pkg.description, 800),
      priceCents: Math.round(Number(pkg.priceCents)),
      deliveryDays: Math.round(Number(pkg.deliveryDays)),
      revisions: Math.round(Number(pkg.revisions)),
    })),
    requirements: (Array.isArray(d?.requirements) ? d.requirements : []).slice(0, 8).map((item, index) => ({
      question: cleanText(item.question, 300),
      required: item.required !== false,
      position: index,
    })),
    acceptedRules: d?.acceptedRules === true,
    adultConfirmed: d?.adultConfirmed === true,
    shopImprint: cleanText(d?.shopImprint, 2000),
  }))
  .handler(async ({ data, context }): Promise<{ id: string }> => {
    if (!data.acceptedRules) throw new Error("Bitte akzeptiere die Verkaufsregeln.");
    if (data.title.length < 3) throw new Error("Bitte einen aussagekräftigen Titel angeben.");
    if (data.description.length < 20) throw new Error("Beschreibe die Leistung mit mindestens 20 Zeichen.");
    if (!data.category) throw new Error("Bitte wähle eine Kategorie.");
    const packageValidationError = validateServicePackages(data.packages);
    if (packageValidationError) throw new Error(packageValidationError);
    const requirementError = validateServiceRequirements(data.requirements);
    if (requirementError) throw new Error(requirementError);

    const profile = await activeProfile(context.supabase, context.userId);
    if (!profile.seller_adult_confirmed_at && !data.adultConfirmed) {
      throw new Error("Bitte bestätige, dass du mindestens 18 Jahre alt bist.");
    }
    const { data: auth, error: authError } = await context.supabase.auth.getUser();
    if (authError || !auth.user?.email_confirmed_at) throw new Error("Bitte bestätige zuerst deine E-Mail-Adresse.");

    const db = await adminDb();
    const isEdit = Boolean(data.id);
    if (isEdit && !validUuid(data.id!)) throw new Error("Angebot nicht gefunden.");
    if (!isEdit) {
      const [activeResult, salesResult, dailyResult] = await Promise.all([
        db.from("listings").select("id", { count: "exact", head: true }).eq("seller_id", context.userId).eq("status", "published"),
        db.from("order_items").select("id", { count: "exact", head: true }).eq("seller_id", context.userId).gt("unit_price_cents", 0),
        db.from("listings").select("id", { count: "exact", head: true }).eq("seller_id", context.userId).gte("created_at", new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString()),
      ]);
      if (activeResult.error || salesResult.error || dailyResult.error) throw new Error("Dein Angebotslimit konnte nicht geprüft werden.");
      const pro = isProActive(Boolean(profile.is_pro), profile.pro_expires_at);
      const limit = getListingLimit(pro, salesResult.count ?? 0);
      const limitError = getListingLimitError(activeResult.count ?? 0, limit);
      if (limitError) throw new Error(limitError.replaceAll("Produktlimit", "Service-Limit"));
      if ((dailyResult.count ?? 0) >= getDailyListingLimit(pro)) throw new Error("Dein Tageslimit für neue Services ist erreicht.");
    }

    const basePackage = data.packages.find((pkg) => pkg.tier === "basic") ?? data.packages[0]!;
    const now = new Date().toISOString();
    const listingPatch = {
      seller_id: context.userId,
      title: data.title,
      description: data.description,
      category: data.category,
      kind: "service" as const,
      price_cents: basePackage.priceCents,
      price_model: "fixed",
      billing_interval: "one_time",
      sale_type: "fixed",
      auction_start_cents: null,
      auction_ends_at: null,
      auction_current_bid_cents: null,
      auction_current_bidder_id: null,
      auction_sold_at: null,
      has_commercial_license: false,
      commercial_price_cents: 0,
      generates_license_key: false,
      order_bump_listing_id: null,
      shipping_mode: "digital",
      shipping_price_cents: 0,
      shipping_carrier: null,
      processing_time: null,
      stock: null,
      cover_url: data.images[0] ?? null,
      images: data.images,
      publish_at: null,
      updated_at: now,
      ...directPublishState(),
    };

    let listingId = data.id ?? null;
    if (listingId) {
      const { data: updated, error } = await db.from("listings")
        .update(listingPatch)
        .eq("id", listingId)
        .eq("seller_id", context.userId)
        .eq("kind", "service")
        .select("id")
        .maybeSingle();
      if (error) throw new Error("Das Service-Angebot konnte nicht gespeichert werden.");
      if (!updated) throw new Error("Angebot nicht gefunden oder keine Berechtigung.");
    } else {
      const { data: inserted, error } = await db.from("listings").insert(listingPatch).select("id").single();
      if (error || !inserted) throw new Error("Das Service-Angebot konnte nicht angelegt werden.");
      listingId = inserted.id;
    }

    const packageRows = data.packages.map((pkg) => ({
      listing_id: listingId!,
      seller_id: context.userId,
      tier: pkg.tier,
      name: pkg.name,
      description: pkg.description,
      price_cents: pkg.priceCents,
      delivery_days: pkg.deliveryDays,
      revisions: pkg.revisions,
      is_active: true,
    }));
    const { error: packageError } = await db.from("listing_packages").upsert(packageRows, { onConflict: "listing_id,tier" });
    if (packageError) {
      if (!isEdit) await db.from("listings").delete().eq("id", listingId);
      throw new Error("Die Service-Pakete konnten nicht gespeichert werden.");
    }
    const activeTiers = data.packages.map((pkg) => pkg.tier);
    const { error: deactivateError } = await db.from("listing_packages")
      .update({ is_active: false })
      .eq("listing_id", listingId)
      .not("tier", "in", `(${activeTiers.join(",")})`);
    if (deactivateError) throw new Error("Nicht mehr genutzte Pakete konnten nicht deaktiviert werden.");

    const { error: deleteRequirementsError } = await db.from("listing_requirements").delete().eq("listing_id", listingId);
    if (deleteRequirementsError) throw new Error("Das Briefing konnte nicht aktualisiert werden.");
    const { error: requirementsError } = await db.from("listing_requirements").insert(data.requirements.map((item, index) => ({
      listing_id: listingId!,
      seller_id: context.userId,
      question: item.question,
      required: item.required,
      position: index,
    })));
    if (requirementsError) throw new Error("Das Briefing konnte nicht gespeichert werden.");

    await db.from("user_roles").upsert({ user_id: context.userId, role: "seller" }, { onConflict: "user_id,role", ignoreDuplicates: true });
    const profilePatch: { seller_adult_confirmed_at?: string; shop_imprint?: string } = {};
    if (!profile.seller_adult_confirmed_at) profilePatch.seller_adult_confirmed_at = now;
    if (data.shopImprint) profilePatch.shop_imprint = data.shopImprint;
    if (Object.keys(profilePatch).length) {
      const { error: profileError } = await db.from("profiles").update(profilePatch).eq("id", context.userId);
      if (profileError) throw new Error("Das Angebot wurde gespeichert, aber die Profilbestätigung konnte nicht gespeichert werden.");
    }
    return { id: listingId };
  });

export type ServiceOrderSummary = {
  id: string;
  order_id: string;
  order_item_id: string;
  listing_id: string;
  buyer_id: string;
  seller_id: string;
  listing_title: string;
  package_name: string;
  price_cents: number;
  delivery_days: number;
  revisions_total: number;
  revisions_used: number;
  status: ServiceOrderStatus;
  due_at: string | null;
  delivered_at: string | null;
  completed_at: string | null;
  created_at: string;
};

const SERVICE_ORDER_COLS = "id,order_id,order_item_id,listing_id,buyer_id,seller_id,listing_title,package_name,price_cents,delivery_days,revisions_total,revisions_used,status,due_at,delivered_at,completed_at,created_at";

export const fetchMyServiceOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ServiceOrderSummary[]> => {
    const { data, error } = await context.supabase
      .from("service_orders")
      .select(SERVICE_ORDER_COLS)
      .or(`buyer_id.eq.${context.userId},seller_id.eq.${context.userId}`)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error("Deine Service-Aufträge konnten nicht geladen werden.");
    return (data ?? []) as ServiceOrderSummary[];
  });

export type ServiceOrderEvent = {
  id: string;
  event_type: string;
  body: string;
  actor_id: string | null;
  created_at: string;
};

export type ServiceDeliveryFile = {
  id: string;
  service_order_id: string;
  file_name: string;
  size_bytes: number;
  created_at: string;
};

export type ServiceOrderDetail = ServiceOrderSummary & {
  delivery_note: string | null;
  revision_note: string | null;
  brief_answers: Record<string, string>;
  brief_submitted_at: string | null;
  work_started_at: string | null;
  requirements: ServiceRequirementSnapshot[];
  events: ServiceOrderEvent[];
  files: ServiceDeliveryFile[];
  viewerRole: "buyer" | "seller";
};

export const fetchServiceOrder = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => ({ id: String(d?.id ?? "") }))
  .handler(async ({ data, context }): Promise<ServiceOrderDetail | null> => {
    if (!validUuid(data.id)) return null;
    const { data: order, error } = await context.supabase.from("service_orders").select("*").eq("id", data.id).maybeSingle();
    if (error) throw new Error("Der Service-Auftrag konnte nicht geladen werden.");
    const viewerRole = order ? serviceOrderViewerRole(context.userId, order) : null;
    if (!order || !viewerRole) return null;
    const [eventsResult, filesResult] = await Promise.all([
      context.supabase.from("service_order_events").select("id,event_type,body,actor_id,created_at").eq("service_order_id", order.id).order("created_at", { ascending: true }),
      context.supabase.from("service_delivery_files").select("id,service_order_id,file_name,size_bytes,created_at").eq("service_order_id", order.id).order("created_at", { ascending: true }),
    ]);
    if (eventsResult.error || filesResult.error) throw new Error("Auftragsdetails konnten nicht geladen werden.");
    return {
      ...(order as unknown as ServiceOrderSummary),
      delivery_note: order.delivery_note,
      revision_note: order.revision_note,
      brief_answers: (order.brief_answers ?? {}) as Record<string, string>,
      brief_submitted_at: order.brief_submitted_at,
      work_started_at: order.work_started_at,
      requirements: (order.requirements_snapshot ?? []) as unknown as ServiceRequirementSnapshot[],
      events: eventsResult.data ?? [],
      files: (filesResult.data ?? []).map((file) => ({ ...file, size_bytes: Number(file.size_bytes) })),
      viewerRole,
    };
  });

async function addServiceEvent(db: SupabaseClient<Database>, serviceOrderId: string, actorId: string, eventType: "brief_submitted" | "delivered" | "revision_requested" | "completed", body: string) {
  const { error } = await db.from("service_order_events").insert({ service_order_id: serviceOrderId, actor_id: actorId, event_type: eventType, body });
  if (error) throw new Error("Das Auftragsprotokoll konnte nicht gespeichert werden.");
}

export const submitServiceBrief = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; answers: Record<string, string> }) => ({
    id: String(d?.id ?? ""),
    answers: Object.fromEntries(Object.entries(d?.answers ?? {}).slice(0, 20).map(([key, value]) => [key, cleanText(value, 5000)])),
  }))
  .handler(async ({ data, context }) => {
    const { data: order, error } = await context.supabase.from("service_orders").select("id,buyer_id,status,requirements_snapshot,delivery_days").eq("id", data.id).maybeSingle();
    if (error || !order || order.buyer_id !== context.userId) throw new Error("Auftrag nicht gefunden oder keine Berechtigung.");
    if (!canSubmitServiceBrief({ userId: context.userId, buyerId: order.buyer_id, status: order.status as ServiceOrderStatus })) {
      throw new Error("Das Briefing wurde bereits übermittelt.");
    }
    const requirements = (order.requirements_snapshot ?? []) as unknown as ServiceRequirementSnapshot[];
    const missing = missingRequiredBriefAnswers(requirements, data.answers);
    if (missing.length) throw new Error(`Bitte beantworte noch: ${missing[0]!.question}`);
    const now = new Date();
    const db = await adminDb();
    const { error: updateError } = await db.from("service_orders").update({
      brief_answers: data.answers,
      brief_submitted_at: now.toISOString(),
      work_started_at: now.toISOString(),
      due_at: serviceOrderDueAt(now, order.delivery_days).toISOString(),
      status: "in_progress",
      updated_at: now.toISOString(),
    }).eq("id", order.id).eq("status", "awaiting_brief");
    if (updateError) throw new Error("Das Briefing konnte nicht gespeichert werden.");
    await addServiceEvent(db, order.id, context.userId, "brief_submitted", "Briefing vollständig übermittelt; Lieferfrist gestartet.");
    return { status: "in_progress" as const };
  });

export const createServiceDeliveryUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; fileName: string; fileSize: number; contentType: string }) => ({
    id: String(d?.id ?? ""),
    fileName: cleanText(d?.fileName, 255),
    fileSize: Math.round(Number(d?.fileSize)),
    contentType: cleanText(d?.contentType, 120),
  }))
  .handler(async ({ data, context }) => {
    const { data: order, error } = await context.supabase.from("service_orders").select("id,seller_id,status").eq("id", data.id).maybeSingle();
    if (error || !order || order.seller_id !== context.userId) throw new Error("Auftrag nicht gefunden oder keine Berechtigung.");
    if (!canDeliverService(order.status as ServiceOrderStatus)) throw new Error("In diesem Status kann keine Datei hochgeladen werden.");
    const extension = data.fileName.toLowerCase().split(".").pop() ?? "";
    if (!data.fileName || !extension || BLOCKED_EXTENSIONS.has(extension)) throw new Error("Dieser Dateityp ist nicht erlaubt.");
    if (!Number.isSafeInteger(data.fileSize) || data.fileSize <= 0 || data.fileSize > MAX_DELIVERY_FILE_BYTES) {
      throw new Error("Die Datei muss größer als 0 Bytes und höchstens 1 GB groß sein.");
    }
    const profile = await activeProfile(context.supabase, context.userId);
    const db = await adminDb();
    const [legacyFiles, deliveryFiles] = await Promise.all([
      db.from("listing_files").select("size_bytes").eq("seller_id", context.userId),
      db.from("service_delivery_files").select("size_bytes,service_orders!inner(seller_id)").eq("service_orders.seller_id", context.userId),
    ]);
    if (legacyFiles.error || deliveryFiles.error) throw new Error("Dein Speicherkontingent konnte nicht geprüft werden.");
    const used = (legacyFiles.data ?? []).reduce((sum, file) => sum + Number(file.size_bytes ?? 0), 0)
      + (deliveryFiles.data ?? []).reduce((sum, file) => sum + Number(file.size_bytes ?? 0), 0);
    const pro = isProActive(Boolean(profile.is_pro), profile.pro_expires_at);
    const quotaError = getStorageQuotaError(used, data.fileSize, pro, profile.extra_storage_steps ?? 0);
    if (quotaError) throw new Error(quotaError);
    const safeName = data.fileName.replace(/[^\w.-]/g, "_").slice(-100);
    const path = `${context.userId}/${order.id}/${crypto.randomUUID()}-${safeName}`;
    const { data: signed, error: signError } = await db.storage.from("service-deliveries").createSignedUploadUrl(path);
    if (signError || !signed) throw new Error("Der sichere Upload konnte nicht vorbereitet werden.");
    return { path, token: signed.token };
  });

export const registerServiceDeliveryFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; path: string; fileName: string; fileSize: number }) => ({
    id: String(d?.id ?? ""),
    path: String(d?.path ?? ""),
    fileName: cleanText(d?.fileName, 255),
    fileSize: Math.round(Number(d?.fileSize)),
  }))
  .handler(async ({ data, context }) => {
    const { data: order, error } = await context.supabase.from("service_orders").select("id,seller_id,status").eq("id", data.id).maybeSingle();
    if (error || !order || order.seller_id !== context.userId) throw new Error("Auftrag nicht gefunden oder keine Berechtigung.");
    if (!canDeliverService(order.status as ServiceOrderStatus)) throw new Error("In diesem Status kann keine Datei gespeichert werden.");
    if (!data.path.startsWith(`${context.userId}/${order.id}/`) || data.fileSize <= 0) throw new Error("Ungültiger Dateipfad.");
    const db = await adminDb();
    const { data: file, error: insertError } = await db.from("service_delivery_files").insert({
      service_order_id: order.id,
      file_path: data.path,
      file_name: data.fileName,
      size_bytes: data.fileSize,
      uploaded_by: context.userId,
    }).select("id").single();
    if (insertError || !file) throw new Error("Die Lieferdatei konnte nicht registriert werden.");
    return { id: file.id };
  });

export const deliverServiceOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; note: string }) => ({ id: String(d?.id ?? ""), note: cleanText(d?.note, 5000) }))
  .handler(async ({ data, context }) => {
    const { data: order, error } = await context.supabase.from("service_orders").select("id,seller_id,status").eq("id", data.id).maybeSingle();
    if (error || !order || order.seller_id !== context.userId) throw new Error("Auftrag nicht gefunden oder keine Berechtigung.");
    if (!canDeliverService(order.status as ServiceOrderStatus)) throw new Error("Der Auftrag ist noch nicht bereit für eine Lieferung.");
    if (data.note.length < 3) throw new Error("Beschreibe kurz, was du lieferst.");
    const now = new Date().toISOString();
    const db = await adminDb();
    const { error: updateError } = await db.from("service_orders").update({ status: "delivered", delivery_note: data.note, delivered_at: now, revision_note: null, updated_at: now }).eq("id", order.id);
    if (updateError) throw new Error("Die Lieferung konnte nicht gespeichert werden.");
    await addServiceEvent(db, order.id, context.userId, "delivered", data.note);
    return { status: "delivered" as const };
  });

export const requestServiceRevision = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; note: string }) => ({ id: String(d?.id ?? ""), note: cleanText(d?.note, 2000) }))
  .handler(async ({ data, context }) => {
    const { data: order, error } = await context.supabase.from("service_orders").select("id,buyer_id,status,revisions_used,revisions_total,delivery_days").eq("id", data.id).maybeSingle();
    if (error || !order || order.buyer_id !== context.userId) throw new Error("Auftrag nicht gefunden oder keine Berechtigung.");
    if (!canRequestServiceRevision({ status: order.status as ServiceOrderStatus, revisionsUsed: order.revisions_used, revisionsTotal: order.revisions_total })) {
      throw new Error("Für dieses Paket ist keine weitere Überarbeitung verfügbar.");
    }
    if (data.note.length < 3) throw new Error("Beschreibe bitte die gewünschte Änderung.");
    const now = new Date();
    const db = await adminDb();
    const { error: updateError } = await db.from("service_orders").update({
      status: "revision_requested",
      revision_note: data.note,
      revisions_used: order.revisions_used + 1,
      due_at: serviceOrderDueAt(now, order.delivery_days).toISOString(),
      updated_at: now.toISOString(),
    }).eq("id", order.id);
    if (updateError) throw new Error("Die Überarbeitung konnte nicht angefragt werden.");
    await addServiceEvent(db, order.id, context.userId, "revision_requested", data.note);
    return { status: "revision_requested" as const };
  });

export const completeServiceOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => ({ id: String(d?.id ?? "") }))
  .handler(async ({ data, context }) => {
    const { data: order, error } = await context.supabase.from("service_orders").select("id,order_id,buyer_id,status").eq("id", data.id).maybeSingle();
    if (error || !order || order.buyer_id !== context.userId) throw new Error("Auftrag nicht gefunden oder keine Berechtigung.");
    if (!canCompleteService(order.status as ServiceOrderStatus)) throw new Error("Nur eine gelieferte Leistung kann abgenommen werden.");
    const now = new Date().toISOString();
    const db = await adminDb();
    const { error: updateError } = await db.from("service_orders").update({ status: "completed", completed_at: now, updated_at: now }).eq("id", order.id).eq("status", "delivered");
    if (updateError) throw new Error("Die Abnahme konnte nicht gespeichert werden.");
    await addServiceEvent(db, order.id, context.userId, "completed", "Käufer hat die Leistung angenommen. Die 10-tägige Treuhandfrist beginnt jetzt.");
    const { data: openOrders, error: openError } = await db.from("service_orders").select("id").eq("order_id", order.order_id).not("status", "in", "(completed,cancelled)");
    if (!openError && (openOrders ?? []).length === 0) {
      await db.from("orders").update({ status: "fulfilled" }).eq("id", order.order_id).eq("status", "paid");
    }
    return { status: "completed" as const, completedAt: now };
  });

export const createServiceDeliveryDownloadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { fileId: string }) => ({ fileId: String(d?.fileId ?? "") }))
  .handler(async ({ data, context }) => {
    const { data: file, error } = await context.supabase.from("service_delivery_files").select("id,service_order_id,file_path,file_name").eq("id", data.fileId).maybeSingle();
    if (error || !file) throw new Error("Datei nicht gefunden oder keine Berechtigung.");
    const { data: order, error: orderError } = await context.supabase.from("service_orders").select("id,buyer_id,seller_id").eq("id", file.service_order_id).maybeSingle();
    if (orderError || !order || !serviceOrderViewerRole(context.userId, order)) throw new Error("Keine Berechtigung für diese Datei.");
    const db = await adminDb();
    const { data: signed, error: signError } = await db.storage.from("service-deliveries").createSignedUrl(file.file_path, 300, { download: file.file_name });
    if (signError || !signed) throw new Error("Der geschützte Download-Link konnte nicht erstellt werden.");
    return { url: signed.signedUrl };
  });

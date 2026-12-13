import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { isProActive } from "@/lib/shopTheme";
import { canManageRole } from "@/lib/security-rules";
import { PRODUCT_CATEGORIES, getProductCategory } from "@/lib/categories";

type Ctx = { supabase: SupabaseClient<Database>; userId: string };

async function assertAdmin(context: Ctx) {
  const { data: profile, error: profileError } = await context.supabase
    .from("profiles")
    .select("banned,suspended_until")
    .eq("id", context.userId)
    .maybeSingle();
  if (profileError) throw new Error("Dein Kontostatus konnte nicht geprüft werden.");
  if (!profile || profile.banned || (profile.suspended_until && new Date(profile.suspended_until) > new Date())) {
    throw new Error("Dein Konto ist derzeit pausiert oder gesperrt.");
  }

  const { data, error } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
  if (error) throw new Error("Deine Admin-Berechtigung konnte nicht geprüft werden.");
  const roles = (data ?? []).map((r: { role: string }) => r.role);
  if (!roles.includes("admin") && !roles.includes("founder")) {
    throw new Error("Nur Admins dürfen das.");
  }
  return roles as string[];
}

export type AdminReport = {
  id: string;
  target_type: string;
  target_id: string;
  reason: string;
  note: string | null;
  evidence_url: string | null;
  status: string;
  admin_note: string | null;
  created_at: string;
  target_handle: string | null;
  target_user_id: string | null;
};

export type AdminContactMessage = {
  id: string;
  name: string;
  email: string;
  message: string;
  handled: boolean;
  created_at: string;
};

export const listContactMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminContactMessage[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("contact_messages")
      .select("id,name,email,message,handled,created_at")
      .order("handled", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error("Kontakt-Nachrichten konnten nicht geladen werden.");
    return (data ?? []) as AdminContactMessage[];
  });

export const markContactMessageHandled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => {
    const id = String(d?.id ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error("Ungültige Nachrichten-ID.");
    }
    return { id };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("contact_messages")
      .update({ handled: true })
      .eq("id", data.id);
    if (error) throw new Error("Nachricht konnte nicht als erledigt markiert werden.");
    return { ok: true };
  });

export const listReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { state: "open" | "closed" }) => ({
    state: d?.state === "closed" ? "closed" as const : "open" as const,
  }))
  .handler(async ({ data: input, context }): Promise<AdminReport[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let query = supabaseAdmin
      .from("reports")
      .select("id,target_type,target_id,reason,note,evidence_url,status,admin_note,created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    query = input.state === "open" ? query.eq("status", "open") : query.neq("status", "open");
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const shopIds = [...new Set((data ?? []).filter((report) => report.target_type === "shop").map((report) => report.target_id))];
    const listingIds = [...new Set((data ?? []).filter((report) => report.target_type === "listing").map((report) => report.target_id))];
    const [{ data: shops, error: shopsError }, { data: listings, error: listingsError }] = await Promise.all([
      shopIds.length
        ? supabaseAdmin.from("profiles").select("id,handle").in("id", shopIds)
        : Promise.resolve({ data: [], error: null }),
      listingIds.length
        ? supabaseAdmin.from("listings").select("id,seller_id").in("id", listingIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (shopsError) throw new Error(shopsError.message);
    if (listingsError) throw new Error(listingsError.message);
    const handleById = new Map((shops ?? []).map((shop) => [shop.id, shop.handle]));
    const sellerByListingId = new Map((listings ?? []).map((listing) => [listing.id, listing.seller_id]));
    return (data ?? []).map((report) => ({
      ...report,
      target_handle: report.target_type === "shop" ? handleById.get(report.target_id) ?? null : null,
      target_user_id: report.target_type === "shop"
        ? report.target_id
        : report.target_type === "listing"
          ? sellerByListingId.get(report.target_id) ?? null
          : null,
    })) as AdminReport[];
  });

export const resolveReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; status: "resolved" | "dismissed"; adminNote?: string }) => ({
    id: String(d.id),
    status: d.status === "dismissed" ? ("dismissed" as const) : ("resolved" as const),
    adminNote: d.adminNote ? String(d.adminNote).slice(0, 500) : null,
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("reports")
      .update({
        status: data.status,
        admin_note: data.adminNote,
        resolved_at: new Date().toISOString(),
        resolved_by: (context as Ctx).userId,
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export type AdminListing = {
  id: string;
  title: string;
  seller_id: string;
  seller_handle: string | null;
  moderation_status: string;
  moderation_note: string | null;
  status: string;
  cover_url: string | null;
  created_at: string;
};

export const listModerationQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminListing[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("listings")
      .select("id,title,seller_id,moderation_status,moderation_note,status,cover_url,created_at")
      .or("moderation_status.eq.pending,moderation_status.eq.rejected,status.eq.draft")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    const sellerIds = [...new Set((data ?? []).map((listing) => listing.seller_id))];
    const { data: profiles } = sellerIds.length
      ? await supabaseAdmin.from("profiles").select("id,handle").in("id", sellerIds)
      : { data: [] };
    const handles = new Map((profiles ?? []).map((profile) => [profile.id, profile.handle]));
    return (data ?? []).map((listing) => ({
      ...listing,
      seller_handle: handles.get(listing.seller_id) ?? null,
    })) as AdminListing[];
  });

export const moderateListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; moderation_status: "approved" | "rejected"; moderation_note?: string }) => ({
    id: String(d.id),
    moderation_status: d.moderation_status === "rejected" ? ("rejected" as const) : ("approved" as const),
    moderation_note: d.moderation_note ? String(d.moderation_note).slice(0, 500) : null,
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: listing, error: listingError } = await supabaseAdmin
      .from("listings")
      .select("kind")
      .eq("id", data.id)
      .maybeSingle();
    if (listingError) throw new Error("Produktstatus konnte nicht geprüft werden.");
    if (!listing) throw new Error("Produkt nicht gefunden.");
    if (data.moderation_status === "approved" && listing.kind !== "digital") {
      throw new Error("CreaHQ unterstützt derzeit nur digitale Produkte.");
    }
    const { error } = await supabaseAdmin
      .from("listings")
      .update(
        data.moderation_status === "approved"
          ? { moderation_status: "approved", status: "published", moderation_note: data.moderation_note }
          : { moderation_status: "rejected", status: "draft", moderation_note: data.moderation_note },
      )
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export type AdminUser = {
  id: string;
  display_name: string | null;
  handle: string | null;
  banned: boolean;
  is_pro: boolean;
  pro_expires_at: string | null;
  is_verified: boolean;
  suspended_until: string | null;
  roles: string[];
};

export const searchUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { q?: string }) => ({ q: String(d?.q ?? "").trim().slice(0, 80) }))
  .handler(async ({ data, context }): Promise<AdminUser[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let query = supabaseAdmin
      .from("profiles")
      .select("id,display_name,handle,banned,is_pro,is_verified,pro_expires_at,suspended_until,created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (data.q) {
      const like = `%${data.q.replace(/[%_,()]/g, "")}%`;
      query = query.or(`display_name.ilike.${like},handle.ilike.${like}`);
    }
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    const ids = (rows ?? []).map((r) => r.id);
    const { data: roleRows } = ids.length
      ? await supabaseAdmin.from("user_roles").select("user_id,role").in("user_id", ids)
      : { data: [] as { user_id: string; role: string }[] };
    return (rows ?? []).map((r) => ({
      ...r,
      is_pro: isProActive(r.is_pro, r.pro_expires_at),
      roles: (roleRows ?? []).filter((x) => x.user_id === r.id).map((x) => String(x.role)),
    })) as AdminUser[];
  });

export const banUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; ban: boolean }) => ({ userId: String(d.userId), ban: Boolean(d.ban) }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    if (data.userId === (context as Ctx).userId) throw new Error("Du kannst dich nicht selbst sperren.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ banned: data.ban, suspended_until: null })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const pauseUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; days?: number; hours?: number }) => {
    const durationHours = d.hours === undefined ? Number(d.days) * 24 : Number(d.hours);
    if (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > 24 * 365) {
      throw new Error("Pausendauer muss zwischen 1 Stunde und 365 Tagen liegen.");
    }
    return { userId: String(d.userId), durationHours };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    if (data.userId === (context as Ctx).userId) throw new Error("Du kannst dich nicht selbst pausieren.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("suspended_until")
      .eq("id", data.userId)
      .maybeSingle();
    if (profileError) throw new Error(profileError.message);
    if (!profile) throw new Error("Nutzer nicht gefunden.");
    const now = Date.now();
    const existingEnd = profile.suspended_until ? new Date(profile.suspended_until).getTime() : now;
    const until = new Date(Math.max(now, existingEnd) + data.durationHours * 60 * 60 * 1000).toISOString();
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ banned: false, suspended_until: until })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);
    return { suspended_until: until };
  });

export const clearUserPause = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string }) => ({ userId: String(d.userId) }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    if (data.userId === (context as Ctx).userId) throw new Error("Du kannst deine eigene Pause nicht beenden.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ suspended_until: null })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const toggleUserRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { targetUserId: string; role: string; action: "add" | "remove" }) => {
    const allowedRoles = ["buyer", "seller", "admin", "founder", "beta_tester"] as const;
    if (!allowedRoles.includes(d.role as (typeof allowedRoles)[number])) throw new Error("Ungültige Rolle.");
    if (d.action !== "add" && d.action !== "remove") throw new Error("Ungültige Aktion.");
    return {
      targetUserId: String(d.targetUserId),
      role: d.role as (typeof allowedRoles)[number],
      action: d.action,
    };
  })
  .handler(async ({ data, context }) => {
    const callerRoles = await assertAdmin(context as Ctx);
    if (
      !["buyer", "seller", "admin", "founder", "beta_tester"].includes(data.role) ||
      !canManageRole(callerRoles, data.role)
    ) {
      throw new Error("Du darfst diese Rolle nicht verwalten.");
    }
    const me = (context as Ctx).userId;
    if (data.role === "founder" && !callerRoles.includes("founder")) {
      throw new Error("Nur Founder dürfen Founder-Rollen vergeben oder entziehen.");
    }
    if (data.targetUserId === me && data.action === "remove" && (data.role === "admin" || data.role === "founder")) {
      throw new Error("Du kannst dir Admin/Founder nicht selbst entziehen.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.action === "add") {
      const { error } = await supabaseAdmin
        .from("user_roles")
        .upsert({ user_id: data.targetUserId, role: data.role }, { onConflict: "user_id,role" });
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabaseAdmin
        .from("user_roles")
        .delete()
        .eq("user_id", data.targetUserId)
        .eq("role", data.role);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export type AdminListingFull = AdminListing & { price_cents: number; currency: string; category: string | null };

export const listAllListings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { q?: string; filter?: string }) => ({
    q: String(d?.q ?? "").trim().slice(0, 80),
    filter: ["all", "approved", "pending", "rejected", "paused", ...PRODUCT_CATEGORIES.map((category) => category.slug)].includes(String(d?.filter)) ? String(d?.filter) : "all",
  }))
  .handler(async ({ data, context }): Promise<AdminListingFull[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let query = supabaseAdmin
      .from("listings")
        .select("id,title,seller_id,moderation_status,moderation_note,status,cover_url,created_at,price_cents,currency,category")
      .order("created_at", { ascending: false })
      .limit(100);
    if (data.q) query = query.ilike("title", `%${data.q.replace(/[%_,()]/g, "")}%`);
    if (data.filter === "all") {
      query = query.eq("status", "published").eq("moderation_status", "approved");
    } else if (data.filter === "paused") {
      query = query.neq("status", "published");
    } else if (getProductCategory(data.filter)) {
      const category = getProductCategory(data.filter)!;
      query = query.in("category", [category.label, ...category.aliases]);
    } else {
      query = query.eq("moderation_status", data.filter);
    }
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return (rows ?? []) as AdminListingFull[];
  });

export const setListingStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; status: "published" | "draft" }) => ({
    id: String(d.id),
    status: d.status === "draft" ? ("draft" as const) : ("published" as const),
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: listing, error: listingError } = await supabaseAdmin
      .from("listings")
      .select("kind")
      .eq("id", data.id)
      .maybeSingle();
    if (listingError) throw new Error("Produktstatus konnte nicht geprüft werden.");
    if (!listing) throw new Error("Produkt nicht gefunden.");
    if (data.status === "published" && listing.kind !== "digital") {
      throw new Error("CreaHQ unterstützt derzeit nur digitale Produkte.");
    }
    const { error } = await supabaseAdmin
      .from("listings")
      .update({
        status: data.status,
        moderation_note: data.status === "draft" ? "admin_paused" : null,
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteListingAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => ({ id: String(d.id) }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: usage } = await supabaseAdmin
      .from("order_items")
      .select("id")
      .eq("listing_id", data.id)
      .limit(1);
    if (usage && usage.length > 0) {
      const { error } = await supabaseAdmin
        .from("listings")
        .update({ status: "archived", moderation_status: "rejected", moderation_note: "Vom Admin archiviert" })
        .eq("id", data.id);
      if (error) throw new Error(error.message);
      return { ok: true, archived: true };
    }
    const { error } = await supabaseAdmin.from("listings").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true, archived: false };
  });

export const setUserPro = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; pro: boolean }) => ({ userId: String(d.userId), pro: Boolean(d.pro) }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    if (data.userId === context.userId) throw new Error("Du kannst deinen eigenen Pro-Status nicht ändern.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ is_pro: data.pro, pro_expires_at: null })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setUserVerified = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; verified: boolean }) => ({
    userId: String(d.userId),
    verified: Boolean(d.verified),
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    if (data.userId === context.userId) throw new Error("Du kannst dich nicht selbst verifizieren.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ is_verified: data.verified })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export type AdminRedeemCode = {
  id: string;
  code: string;
  code_type: "founder" | "pro" | "beta_tester" | "discount";
  max_uses: number | null;
  used_count: number;
  created_at: string;
  valid_until: string | null;
  duration_days: number | null;
  discount_percent: number | null;
};

export const listRedeemCodes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminRedeemCode[]> => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: redeemCodes, error: redeemError }, { data: discounts, error: discountError }] = await Promise.all([
      supabaseAdmin
        .from("founder_redeem_codes")
        .select("id,code,code_type,max_uses,used_count,created_at,valid_until,duration_days")
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("discount_codes")
        .select("id,code,amount,max_uses,used_count,created_at,valid_until")
        .is("owner_id", null)
        .order("created_at", { ascending: false }),
    ]);
    if (redeemError) throw new Error(redeemError.message);
    if (discountError) throw new Error(discountError.message);
    const mappedRedeems = (redeemCodes ?? []).map((item) => ({
      ...item,
      code_type: item.code_type as AdminRedeemCode["code_type"],
      valid_until: item.valid_until,
      duration_days: item.duration_days,
      discount_percent: null,
    }));
    const mappedDiscounts = (discounts ?? []).map((item) => ({
      id: item.id,
      code: item.code,
      code_type: "discount" as const,
      max_uses: item.max_uses,
      used_count: item.used_count,
      created_at: item.created_at,
      valid_until: item.valid_until,
      duration_days: null,
      discount_percent: item.amount,
    }));
    return [...mappedRedeems, ...mappedDiscounts].sort((a, b) => b.created_at.localeCompare(a.created_at));
  });

export const createRedeemCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    code?: string;
    codeType: string;
    maxUses?: number | null;
    validDays?: number | null;
    durationDays?: number | null;
    discountPercent?: number | null;
  }) => {
    const codeType = ["founder", "pro", "discount"].includes(d.codeType)
      ? (d.codeType as AdminRedeemCode["code_type"])
      : null;
    const code = String(d.code ?? "").trim().toUpperCase();
    const maxUses = d.maxUses == null ? null : Number(d.maxUses);
    const validDays = d.validDays == null ? null : Number(d.validDays);
    const durationDays = d.durationDays == null ? null : Number(d.durationDays);
    const discountPercent = d.discountPercent == null ? null : Number(d.discountPercent);
    if (!codeType) throw new Error("Ungültiger Code-Typ.");
    if (code && !/^[A-Z0-9-]{3,40}$/.test(code)) throw new Error("Der Code darf nur Buchstaben, Zahlen und Bindestriche enthalten.");
    if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000000)) {
      throw new Error("Die maximale Einlösungszahl muss mindestens 1 sein.");
    }
    if (validDays !== null && (!Number.isInteger(validDays) || validDays < 1 || validDays > 3650)) {
      throw new Error("Die Code-Gültigkeit muss zwischen 1 und 3650 Tagen liegen.");
    }
    if (durationDays !== null && (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650)) {
      throw new Error("Die Pro-Laufzeit muss zwischen 1 und 3650 Tagen liegen.");
    }
    if (codeType === "pro" && durationDays === null) throw new Error("Bitte gib die Pro-Laufzeit in Tagen an.");
    if (codeType === "discount" && (discountPercent === null || !Number.isInteger(discountPercent) || discountPercent < 1 || discountPercent > 90)) {
      throw new Error("Der Rabatt muss zwischen 1 und 90 Prozent liegen.");
    }
    return { code, codeType, maxUses, validDays, durationDays, discountPercent };
  })
  .handler(async ({ data, context }) => {
    const callerRoles = await assertAdmin(context as Ctx);
    if (data.codeType === "founder" && !callerRoles.includes("founder")) {
      throw new Error("Nur Founder dürfen Founder-Einlösecodes erstellen.");
    }
    if (data.codeType === "discount" && !callerRoles.includes("founder")) {
      throw new Error("Nur Founder dürfen plattformweite Rabattcodes erstellen.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const code = data.code || `CREAHQ-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
    const validUntil = data.validDays === null ? null : new Date(Date.now() + data.validDays * 24 * 60 * 60 * 1000).toISOString();
    if (data.codeType === "discount") {
      const { data: created, error } = await supabaseAdmin
        .from("discount_codes")
        .insert({
          code,
          owner_id: null,
          scope: "global",
          kind: "percent",
          amount: data.discountPercent ?? 0,
          max_uses: data.maxUses,
          valid_until: validUntil,
        })
        .select("id,code,amount,max_uses,used_count,created_at,valid_until")
        .single();
      if (error) throw new Error(error.message);
      return {
        id: created.id,
        code: created.code,
        code_type: "discount",
        max_uses: created.max_uses,
        used_count: created.used_count,
        created_at: created.created_at,
        valid_until: created.valid_until,
        duration_days: null,
        discount_percent: created.amount,
      } satisfies AdminRedeemCode;
    }
    const grantsRole = data.codeType === "founder" ? "founder" : "buyer";
    const { data: created, error } = await supabaseAdmin
      .from("founder_redeem_codes")
      .insert({
        code,
        code_type: data.codeType,
        grants_role: grantsRole,
        max_uses: data.maxUses,
        valid_until: validUntil,
        duration_days: data.durationDays,
      })
      .select("id,code,code_type,max_uses,used_count,created_at,valid_until,duration_days")
      .single();
    if (error) throw new Error(error.message);
    return { ...created, code_type: created.code_type as AdminRedeemCode["code_type"], discount_percent: null } as AdminRedeemCode;
  });

export const deleteRedeemCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; codeType: AdminRedeemCode["code_type"] }) => ({
    id: String(d.id),
    codeType: d.codeType,
  }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const table = data.codeType === "discount" ? "discount_codes" : "founder_redeem_codes";
    const { error } = await supabaseAdmin.from(table).delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

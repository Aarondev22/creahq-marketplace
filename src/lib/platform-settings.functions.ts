import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin, type AdminCtx } from "@/lib/admin.functions";
import type { Json } from "@/integrations/supabase/types";
import {
  PRODUCT_SLIDE_TYPES,
  effectiveModerationMode,
  maskApiKey,
  sanitizeHeroSlides,
  visibleHeroSlides,
  type HeroSlide,
  type ModerationMode,
} from "@/lib/hero-slides";
import {
  PLATFORM_TAX_MODE_LABEL,
  normalizePlatformTaxMode,
  type PlatformTaxMode,
} from "@/lib/tax-rules";

const SETTINGS_ID = 1;
const LISTING_HREF_RE = /^\/listing\/([0-9a-f-]{36})/i;

/** Signed storage URLs are long and expire. All public buckets work without the token. */
function publicStorageUrl(url: string | null): string | null {
  if (!url) return null;
  const marker = "/storage/v1/object/sign/";
  const index = url.indexOf(marker);
  if (index === -1) return url;
  return `${url.slice(0, index)}/storage/v1/object/public/${url.slice(index + marker.length).split("?")[0]}`;
}

/** Product slides always use the current public cover of the linked listing. */
async function resolveProductSlideImages(slides: HeroSlide[]): Promise<HeroSlide[]> {
  const ids = [...new Set(
    slides
      .map((slide) => (PRODUCT_SLIDE_TYPES.includes(slide.type) ? LISTING_HREF_RE.exec(slide.href)?.[1] : undefined))
      .filter((id): id is string => Boolean(id)),
  )];
  if (ids.length === 0) return slides;
  const db = await admin();
  const { data, error } = await db.from("listings").select("id,cover_url").in("id", ids);
  if (error) return slides;
  const coverById = new Map((data ?? []).map((row) => [row.id, publicStorageUrl(row.cover_url)]));
  return slides.map((slide) => {
    if (!PRODUCT_SLIDE_TYPES.includes(slide.type)) return slide;
    const id = LISTING_HREF_RE.exec(slide.href)?.[1];
    const cover = id ? coverById.get(id) : null;
    return cover ? { ...slide, imageUrl: cover } : slide;
  });
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function upsertSettings(patch: Record<string, unknown>) {
  const db = await admin();
  const { error } = await db
    .from("platform_settings")
    .upsert({ id: SETTINGS_ID, ...patch, updated_at: new Date().toISOString() } as never, { onConflict: "id" });
  if (error) {
    console.error("[platform-settings] save failed", error.message);
    throw new Error("Einstellungen konnten nicht gespeichert werden. Ist die neueste Datenbank-Migration angewendet?");
  }
}

/** Öffentlich: nur aktive, bereinigte Slides – fällt bei Fehlern auf Standard-Slides zurück. */
export const fetchHeroSlides = createServerFn({ method: "GET" }).handler(async (): Promise<HeroSlide[]> => {
  try {
    const db = await admin();
    const { data, error } = await db.from("platform_settings").select("hero_slides").eq("id", SETTINGS_ID).maybeSingle();
    if (error) return visibleHeroSlides(null);
    return await resolveProductSlideImages(visibleHeroSlides((data as { hero_slides?: unknown } | null)?.hero_slides));
  } catch {
    return visibleHeroSlides(null);
  }
});

export type AdminPlatformSettings = {
  heroSlides: HeroSlide[];
  moderationMode: ModerationMode;
  storedModerationMode: ModerationMode;
  apiKeyMasked: string | null;
  migrationMissing: boolean;
  platformTaxMode: PlatformTaxMode;
  launchNoticeEnabled: boolean;
};

export const fetchAdminPlatformSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminPlatformSettings> => {
    await assertAdmin(context as AdminCtx);
    const db = await admin();
    const { data, error } = await db
      .from("platform_settings")
      .select("hero_slides,moderation_mode,ai_api_key,platform_tax_mode")
      .eq("id", SETTINGS_ID)
      .maybeSingle();
    if (error) {
      return { heroSlides: [], moderationMode: "manual", storedModerationMode: "manual", apiKeyMasked: null, migrationMissing: true, platformTaxMode: "kleinunternehmer", launchNoticeEnabled: false };
    }
    const row = (data ?? {}) as { hero_slides?: unknown; moderation_mode?: string | null; ai_api_key?: string | null; platform_tax_mode?: string | null };
    const hasKey = !!row.ai_api_key;
    const launchResult = await db
      .from("platform_settings")
      .select("launch_notice_enabled")
      .eq("id", SETTINGS_ID)
      .maybeSingle();
    return {
      heroSlides: await resolveProductSlideImages(sanitizeHeroSlides(row.hero_slides)),
      moderationMode: effectiveModerationMode(row.moderation_mode, hasKey),
      storedModerationMode: row.moderation_mode === "ai_autopilot" ? "ai_autopilot" : "manual",
      apiKeyMasked: maskApiKey(row.ai_api_key),
      migrationMissing: false,
      platformTaxMode: normalizePlatformTaxMode(row.platform_tax_mode),
      launchNoticeEnabled: Boolean((launchResult.data as { launch_notice_enabled?: unknown } | null)?.launch_notice_enabled),
    };
  });

export const PLATFORM_TAX_CONFIRM_PHRASE = "UMSTELLEN";

/** Öffentlich: Vorab-Launch-Hinweis (ersetzt ggf. den Kaufen-Button). */
export const fetchPublicLaunchSettings = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ launchNoticeEnabled: boolean }> => {
    try {
      const db = await admin();
      const { data, error } = await db
        .from("platform_settings")
        .select("launch_notice_enabled")
        .eq("id", SETTINGS_ID)
        .maybeSingle();
      if (error) return { launchNoticeEnabled: false };
      return {
        launchNoticeEnabled: Boolean((data as { launch_notice_enabled?: unknown } | null)?.launch_notice_enabled),
      };
    } catch {
      return { launchNoticeEnabled: false };
    }
  },
);

/** Admin: Verkaufsstart-Hinweis an-/ausschalten (Standard: aus). */
export const saveLaunchNoticeEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { enabled: unknown }) => ({ enabled: Boolean(d?.enabled) }))
  .handler(async ({ data, context }): Promise<{ enabled: boolean }> => {
    await assertAdmin(context as AdminCtx);
    await upsertSettings({ launch_notice_enabled: data.enabled });
    return { enabled: data.enabled };
  });

/** Öffentlich: aktueller Steuerstatus der Plattform (für Preis- und Checkout-Hinweise). */
export const fetchPlatformTaxMode = createServerFn({ method: "GET" }).handler(
  async (): Promise<PlatformTaxMode> => {
    try {
      const db = await admin();
      const { data, error } = await db
        .from("platform_settings")
        .select("platform_tax_mode")
        .eq("id", SETTINGS_ID)
        .maybeSingle();
      if (error) return "kleinunternehmer";
      return normalizePlatformTaxMode((data as { platform_tax_mode?: unknown } | null)?.platform_tax_mode);
    } catch {
      return "kleinunternehmer";
    }
  },
);

/** Admin: Steuerstatus nur mit ausdrücklicher Bestätigung umstellen. */
export const savePlatformTaxMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { mode: unknown; confirm: unknown }) => ({
    mode: normalizePlatformTaxMode(d?.mode),
    confirm: String(d?.confirm ?? "").trim(),
  }))
  .handler(async ({ data, context }): Promise<{ mode: PlatformTaxMode; label: string }> => {
    await assertAdmin(context as AdminCtx);
    if (data.confirm !== PLATFORM_TAX_CONFIRM_PHRASE) {
      throw new Error(`Bitte bestätige die Umstellung mit „${PLATFORM_TAX_CONFIRM_PHRASE}“.`);
    }
    await upsertSettings({ platform_tax_mode: data.mode });
    return { mode: data.mode, label: PLATFORM_TAX_MODE_LABEL[data.mode] };
  });

export const saveHeroSlides = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slides: unknown }) => ({ slides: sanitizeHeroSlides(d?.slides) }))
  .handler(async ({ data, context }): Promise<HeroSlide[]> => {
    await assertAdmin(context as AdminCtx);
    await upsertSettings({ hero_slides: data.slides as unknown as Json });
    return data.slides;
  });

export type ShowcasePickerProduct = {
  id: string;
  title: string;
  price_cents: number;
  cover_url: string | null;
  seller_handle: string | null;
};

export type ShowcasePickerShop = {
  id: string;
  handle: string | null;
  display_name: string | null;
  image_url: string | null;
  avatar_url: string | null;
};

export type ShowcasePickers = {
  products: ShowcasePickerProduct[];
  shops: ShowcasePickerShop[];
};

/** Admin: Produkt- und Shop-Auswahl für Schaufenster-Slides. */
export const fetchShowcasePickers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ShowcasePickers> => {
    await assertAdmin(context as AdminCtx);
    const db = await admin();
    const { data: listingRows, error: listingsError } = await db
      .from("listings")
      .select("id,title,price_cents,cover_url,seller_id")
      .eq("status", "published")
      .eq("moderation_status", "approved")
      .eq("kind", "digital")
      .order("created_at", { ascending: false })
      .limit(200);
    if (listingsError) throw new Error("Produkte für die Auswahl konnten nicht geladen werden.");

    const sellerIds = [...new Set((listingRows ?? []).map((row) => row.seller_id))];
    const { data: sellerProfiles } = sellerIds.length
      ? await db.from("profiles").select("id,handle").in("id", sellerIds)
      : { data: [] as { id: string; handle: string | null }[] };
    const handleById = new Map((sellerProfiles ?? []).map((profile) => [profile.id, profile.handle]));

    const { data: shopRows, error: shopsError } = await db
      .from("profiles")
      .select("id,handle,display_name,avatar_url,banner_url")
      .not("handle", "is", null)
      .order("created_at", { ascending: false })
      .limit(80);
    if (shopsError) throw new Error("Shops für die Auswahl konnten nicht geladen werden.");

    return {
      products: (listingRows ?? []).map((row) => ({
        id: row.id,
        title: row.title,
        price_cents: row.price_cents ?? 0,
        cover_url: publicStorageUrl(row.cover_url),
        seller_handle: handleById.get(row.seller_id) ?? null,
      })),
      shops: (shopRows ?? []).map((row) => ({
        id: row.id,
        handle: row.handle,
        display_name: row.display_name,
        image_url: publicStorageUrl(row.banner_url || row.avatar_url || null),
        avatar_url: publicStorageUrl(row.avatar_url),
      })),
    };
  });

export const saveModerationMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { mode: unknown }) => ({ mode: d?.mode === "ai_autopilot" ? ("ai_autopilot" as const) : ("manual" as const) }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as AdminCtx);
    await upsertSettings({ moderation_mode: data.mode });
    return { mode: data.mode };
  });

export const saveAiApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { key: unknown }) => {
    const key = typeof d?.key === "string" ? d.key.trim() : "";
    if (key && (key.length < 20 || key.length > 300 || /\s/.test(key))) {
      throw new Error("Der API-Key sieht ungültig aus.");
    }
    return { key };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context as AdminCtx);
    await upsertSettings({ ai_api_key: data.key || null, ...(data.key ? {} : { moderation_mode: "manual" }) });
    return { apiKeyMasked: maskApiKey(data.key || null) };
  });

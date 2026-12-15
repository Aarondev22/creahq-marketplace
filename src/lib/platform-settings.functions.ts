import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin, type AdminCtx } from "@/lib/admin.functions";
import type { Json } from "@/integrations/supabase/types";
import {
  effectiveModerationMode,
  maskApiKey,
  sanitizeHeroSlides,
  visibleHeroSlides,
  type HeroSlide,
  type ModerationMode,
} from "@/lib/hero-slides";

const SETTINGS_ID = 1;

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
    return visibleHeroSlides((data as { hero_slides?: unknown } | null)?.hero_slides);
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
};

export const fetchAdminPlatformSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminPlatformSettings> => {
    await assertAdmin(context as AdminCtx);
    const db = await admin();
    const { data, error } = await db
      .from("platform_settings")
      .select("hero_slides,moderation_mode,ai_api_key")
      .eq("id", SETTINGS_ID)
      .maybeSingle();
    if (error) {
      return { heroSlides: [], moderationMode: "manual", storedModerationMode: "manual", apiKeyMasked: null, migrationMissing: true };
    }
    const row = (data ?? {}) as { hero_slides?: unknown; moderation_mode?: string | null; ai_api_key?: string | null };
    const hasKey = !!row.ai_api_key;
    return {
      heroSlides: sanitizeHeroSlides(row.hero_slides),
      moderationMode: effectiveModerationMode(row.moderation_mode, hasKey),
      storedModerationMode: row.moderation_mode === "ai_autopilot" ? "ai_autopilot" : "manual",
      apiKeyMasked: maskApiKey(row.ai_api_key),
      migrationMissing: false,
    };
  });

export const saveHeroSlides = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slides: unknown }) => ({ slides: sanitizeHeroSlides(d?.slides) }))
  .handler(async ({ data, context }): Promise<HeroSlide[]> => {
    await assertAdmin(context as AdminCtx);
    await upsertSettings({ hero_slides: data.slides as unknown as Json });
    return data.slides;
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

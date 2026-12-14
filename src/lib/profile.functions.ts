import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  canUseReservedSystemNames,
  isReservedSystemName,
  RESERVED_SYSTEM_NAME_ERROR,
} from "@/lib/security-rules";

const HANDLE_RE = /^[a-z0-9_-]{3,30}$/;

export const updateProfileIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { displayName: string; handle: string; shopImprint?: string }) => ({
    displayName: String(input?.displayName ?? "").trim(),
    handle: String(input?.handle ?? "").trim().toLowerCase(),
    shopImprint: input?.shopImprint === undefined ? undefined : String(input.shopImprint).trim(),
  }))
  .handler(async ({ data, context }) => {
    if (!data.displayName || data.displayName.length > 100) {
      throw new Error("Der Anzeigename muss zwischen 1 und 100 Zeichen lang sein.");
    }
    if (!HANDLE_RE.test(data.handle)) {
      throw new Error("Der Handle muss 3–30 Zeichen lang sein und darf nur a–z, 0–9, _ und - enthalten.");
    }
    if (data.shopImprint !== undefined && data.shopImprint.length > 2000) {
      throw new Error("Die rechtlichen Angaben dürfen höchstens 2.000 Zeichen enthalten.");
    }

    if (isReservedSystemName(data.displayName) || isReservedSystemName(data.handle)) {
      const { data: roleRows, error: roleError } = await context.supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", context.userId);
      if (roleError) throw new Error("Deine Berechtigung für diesen Namen konnte nicht geprüft werden.");
      if (!canUseReservedSystemNames((roleRows ?? []).map((row) => row.role))) {
        throw new Error(RESERVED_SYSTEM_NAME_ERROR);
      }
    }

    const { data: existing, error: lookupError } = await context.supabase
      .from("profiles")
      .select("id")
      .eq("handle", data.handle)
      .neq("id", context.userId)
      .maybeSingle();
    if (lookupError) throw new Error("Die Handle-Verfügbarkeit konnte nicht geprüft werden.");
    if (existing) throw new Error("Dieser Handle ist schon vergeben.");

    const { error: updateError } = await context.supabase
      .from("profiles")
      .update({
        display_name: data.displayName,
        handle: data.handle,
        ...(data.shopImprint !== undefined ? { shop_imprint: data.shopImprint || null } : {}),
      })
      .eq("id", context.userId);
    if (updateError) {
      if (updateError.code === "23505") throw new Error("Dieser Handle ist schon vergeben.");
      throw new Error("Dein Profil konnte nicht gespeichert werden.");
    }

    return { displayName: data.displayName, handle: data.handle };
  });

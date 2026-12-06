import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

type VoucherRecord = {
  id: string;
  code: string;
  creator_id: string;
  initial_cents: number;
  balance_cents: number;
  buyer_id: string | null;
  active: boolean;
  created_at: string;
};

async function assertActiveCreator(context: {
  supabase: SupabaseClient<Database>;
  userId: string;
}) {
  const { data: profile, error: profileError } = await context.supabase
    .from("profiles")
    .select("banned,suspended_until")
    .eq("id", context.userId)
    .maybeSingle();
  if (profileError) throw new Error("Dein Kontostatus konnte nicht geprüft werden.");
  if (
    !profile ||
    profile.banned ||
    (profile.suspended_until && new Date(profile.suspended_until) > new Date())
  ) {
    throw new Error("Dein Konto ist derzeit pausiert oder gesperrt.");
  }
  const { data: roles, error: roleError } = await context.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId);
  if (roleError) throw new Error("Deine Creator-Berechtigung konnte nicht geprüft werden.");
  if (!(roles ?? []).some((role) => role.role === "seller")) {
    throw new Error("Shop-Codes sind nur für Creator verfügbar.");
  }
}

export const listShopGiftVouchers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<VoucherRecord[]> => {
    await assertActiveCreator(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("shop_gift_vouchers")
      .select("id,code,creator_id,initial_cents,balance_cents,buyer_id,active,created_at")
      .eq("creator_id", context.userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error("Wertgutscheine konnten nicht geladen werden.");
    return data ?? [];
  });

export const createShopGiftVoucher = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { code: string; amountCents: number }) => {
    const code = String(d?.code ?? "")
      .trim()
      .toUpperCase();
    const amountCents = Number(d?.amountCents);
    if (!/^[A-Z0-9-]{3,40}$/.test(code))
      throw new Error("Der Code darf 3–40 Buchstaben, Zahlen oder Bindestriche enthalten.");
    if (!Number.isSafeInteger(amountCents) || amountCents < 50 || amountCents > 1_000_000) {
      throw new Error("Der Gutscheinwert muss zwischen 0,50 € und 10.000,00 € liegen.");
    }
    return { code, amountCents };
  })
  .handler(async ({ data, context }) => {
    await assertActiveCreator(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: discount, error: discountError }, { data: voucher, error: voucherError }] =
      await Promise.all([
        supabaseAdmin.from("discount_codes").select("id").eq("code", data.code).maybeSingle(),
        supabaseAdmin.from("shop_gift_vouchers").select("id").eq("code", data.code).maybeSingle(),
      ]);
    if (discountError || voucherError)
      throw new Error("Der Gutscheincode konnte nicht auf Verfügbarkeit geprüft werden.");
    if (discount || voucher) throw new Error("Dieser Code ist bereits vergeben.");
    const { data: created, error } = await supabaseAdmin
      .from("shop_gift_vouchers")
      .insert({
        code: data.code,
        creator_id: context.userId,
        initial_cents: data.amountCents,
        balance_cents: data.amountCents,
      })
      .select("id,code,creator_id,initial_cents,balance_cents,buyer_id,active,created_at")
      .single();
    if (error)
      throw new Error(
        error.code === "23505"
          ? "Dieser Code ist bereits vergeben."
          : "Der Wertgutschein konnte nicht erstellt werden.",
      );
    return created;
  });

export const setShopGiftVoucherActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; active: boolean }) => ({
    id: String(d?.id ?? ""),
    active: d?.active === true,
  }))
  .handler(async ({ data, context }) => {
    await assertActiveCreator(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: updated, error } = await supabaseAdmin
      .from("shop_gift_vouchers")
      .update({ active: data.active })
      .eq("id", data.id)
      .eq("creator_id", context.userId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error("Der Gutscheinstatus konnte nicht geändert werden.");
    if (!updated) throw new Error("Wertgutschein nicht gefunden.");
    return { ok: true };
  });

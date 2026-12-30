import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { validateShopCode } from "@/lib/shop-code-rules";

export type ShopVoucherRecord = {
  id: string;
  code: string;
  seller_id: string;
  buyer_id: string | null;
  amount_cents: number;
  balance_cents: number;
  active: boolean;
  max_uses: number | null;
  used_count: number;
  valid_until: string | null;
};

export type ShopDiscountRecord = {
  id: string;
  code: string;
  amount: number;
  kind: string;
  active: boolean;
  used_count: number;
  max_uses: number | null;
  valid_until: string | null;
};

const SHOP_CODE_RE = /^[A-Z0-9-]{3,40}$/;

export const fetchShopCodes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Unyped access because the new voucher columns may not be in the generated types yet.
    const db = context.supabase as unknown as SupabaseClient;
    const [vouchers, discounts] = await Promise.all([
      db
        .from("shop_vouchers")
        .select("id,code,seller_id,buyer_id,amount_cents,balance_cents,active,max_uses,used_count,valid_until")
        .order("created_at", { ascending: false }),
      db
        .from("discount_codes")
        .select("id,code,amount,kind,active,used_count,max_uses,valid_until")
        .eq("owner_id", context.userId)
        .order("created_at", { ascending: false }),
    ]);
    if (vouchers.error) {
      console.warn("Shop vouchers are unavailable; continuing without voucher data.", vouchers.error);
    }
    if (discounts.error)
      throw new Error("Die Codes konnten nicht geladen werden.");
    const voucherRows = (vouchers.data ?? []) as ShopVoucherRecord[];
    const discountRows = (discounts.data ?? []) as ShopDiscountRecord[];
    const wallet = voucherRows.filter((v) => v.buyer_id === context.userId);
    const sellerIds = [...new Set(wallet.map((v) => v.seller_id))];
    const { data: shops } = sellerIds.length
      ? await db.from("profiles").select("id,handle,display_name").in("id", sellerIds)
      : { data: [] as { id: string; handle: string | null; display_name: string | null }[] };
    return {
      issued: voucherRows.filter((v) => v.seller_id === context.userId),
      wallet: wallet.map(({ code: _code, ...v }) => ({
        ...v,
        shop:
          (shops ?? []).find((p: { id: string }) => p.id === v.seller_id)?.display_name ?? "Shop",
      })),
      discounts: discountRows,
    };
  });

export const createShopCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      kind: z.enum(["percent", "credit"]),
      amount: z.number().int().positive().max(1000000),
      code: z.string().optional(),
      maxUses: z.number().int().min(1).max(1000000).nullable().optional(),
      validDays: z.number().int().min(1).max(3650).nullable().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { data: active } = await context.supabase.rpc("is_account_active");
    const { data: roles, error: rolesError } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (rolesError) throw new Error("Dein Creator-Status konnte nicht geprüft werden.");
    const hasCreatorRole = !!roles?.some((r) => ["seller", "founder", "admin"].includes(r.role));
    let ownsListing = false;
    if (!hasCreatorRole) {
      const { data: listing, error: listingError } = await context.supabase
        .from("listings")
        .select("id")
        .eq("seller_id", context.userId)
        .limit(1)
        .maybeSingle();
      if (listingError) throw new Error("Dein Creator-Status konnte nicht geprüft werden.");
      ownsListing = !!listing;
    }
    if (!active || (!hasCreatorRole && !ownsListing))
      throw new Error("Nur aktive Creator können Shop-Codes ausstellen.");
    if (data.kind === "percent" && data.amount > 100)
      throw new Error("Der Rabatt darf höchstens 100 % betragen.");

    const customCode = (data.code ?? "").trim().toUpperCase();
    if (customCode) {
      const validation = validateShopCode(customCode);
      if (!validation.ok) throw new Error(validation.error);
    }

    const maxUses = data.maxUses ?? null;
    const validDays = data.validDays ?? null;
    const validUntil =
      validDays === null ? null : new Date(Date.now() + validDays * 24 * 60 * 60 * 1000).toISOString();

    const db = context.supabase as unknown as SupabaseClient;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Only compare against the caller's own codes, never against foreign codes.
    async function ownCodeExists(code: string) {
      const [discountHit, voucherHit] = await Promise.all([
        supabaseAdmin.from("discount_codes").select("id").ilike("code", code).eq("owner_id", context.userId).limit(1),
        supabaseAdmin.from("shop_vouchers").select("id").ilike("code", code).eq("seller_id", context.userId).limit(1),
      ]);
      if (discountHit.error) throw new Error("Der Code konnte nicht geprüft werden.");
      if (voucherHit.error) throw new Error("Der Code konnte nicht geprüft werden.");
      return (discountHit.data?.length ?? 0) > 0 || (voucherHit.data?.length ?? 0) > 0;
    }

    let code = customCode || `SHOP-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
    if (customCode && (await ownCodeExists(customCode))) {
      throw new Error("Der Code konnte nicht erstellt werden. Bitte wähle einen anderen.");
    }
    if (!customCode) {
      for (let attempt = 0; attempt < 5 && (await ownCodeExists(code)); attempt++) {
        code = `SHOP-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
      }
    }

    const result =
      data.kind === "credit"
        ? await db.from("shop_vouchers").insert({
            code,
            seller_id: context.userId,
            amount_cents: data.amount,
            balance_cents: data.amount,
            max_uses: maxUses,
            used_count: 0,
            valid_until: validUntil,
          })
        : await db.from("discount_codes").insert({
            code,
            owner_id: context.userId,
            scope: "shop",
            kind: "percent",
            amount: data.amount,
            max_uses: maxUses,
            valid_until: validUntil,
          });
    if (result.error) {
      if ((result.error as { code?: string }).code === "23505") {
        throw new Error("Der Code konnte nicht erstellt werden. Bitte wähle einen anderen.");
      }
      throw new Error("Der Shop-Code konnte nicht erstellt werden.");
    }
    return { code };
  });

export const setShopCodeActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({ id: z.string().uuid(), kind: z.enum(["percent", "credit"]), active: z.boolean() }),
  )
  .handler(async ({ data, context }) => {
    const { data: active } = await context.supabase.rpc("is_account_active");
    if (!active) throw new Error("Dein Konto ist gesperrt.");
    const { data: own, error: ownerError } =
      data.kind === "credit"
        ? await context.supabase
            .from("shop_vouchers")
            .select("id")
            .eq("id", data.id)
            .eq("seller_id", context.userId)
            .maybeSingle()
        : await context.supabase
            .from("discount_codes")
            .select("id")
            .eq("id", data.id)
            .eq("owner_id", context.userId)
            .maybeSingle();
    if (ownerError) throw new Error("Der Code konnte nicht geprüft werden.");
    if (!own) throw new Error("Dieser Code gehört nicht deinem Shop.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } =
      data.kind === "credit"
        ? await supabaseAdmin
            .from("shop_vouchers")
            .update({ active: data.active })
            .eq("id", own.id)
            .eq("seller_id", context.userId)
        : await supabaseAdmin
            .from("discount_codes")
            .update({ active: data.active })
            .eq("id", own.id)
            .eq("owner_id", context.userId);
    if (error) throw new Error("Der Code konnte nicht geändert werden.");
    return { ok: true };
  });

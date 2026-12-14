import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const fetchShopCodes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [vouchers, discounts] = await Promise.all([
      context.supabase
        .from("shop_vouchers")
        .select("id,code,seller_id,buyer_id,amount_cents,balance_cents,active")
        .order("created_at", { ascending: false }),
      context.supabase
        .from("discount_codes")
        .select("id,code,amount,kind,active,used_count")
        .eq("owner_id", context.userId)
        .order("created_at", { ascending: false }),
    ]);
    if (vouchers.error) {
      console.warn("Shop vouchers are unavailable; continuing without voucher data.", vouchers.error);
    }
    if (discounts.error)
      throw new Error("Die Codes konnten nicht geladen werden.");
    const wallet = (vouchers.data ?? []).filter((v) => v.buyer_id === context.userId);
    const sellerIds = [...new Set(wallet.map((v) => v.seller_id))];
    const { data: shops } = sellerIds.length
      ? await context.supabase.from("profiles").select("id,handle,display_name").in("id", sellerIds)
      : { data: [] };
    return {
      issued: (vouchers.data ?? []).filter((v) => v.seller_id === context.userId),
      wallet: wallet.map(({ code: _code, ...v }) => ({
        ...v,
        shop: shops?.find((p) => p.id === v.seller_id)?.display_name ?? "Shop",
      })),
      discounts: discounts.data ?? [],
    };
  });

export const createShopCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      kind: z.enum(["percent", "credit"]),
      amount: z.number().int().positive().max(1000000),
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
    const code = `SHOP-${crypto.randomUUID().replace(/-/g, "").toUpperCase()}`;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result =
      data.kind === "credit"
        ? await supabaseAdmin.from("shop_vouchers").insert({
            code,
            seller_id: context.userId,
            amount_cents: data.amount,
            balance_cents: data.amount,
          })
        : await supabaseAdmin.from("discount_codes").insert({
            code,
            owner_id: context.userId,
            scope: "shop",
            kind: "percent",
            amount: data.amount,
          });
    if (result.error) throw new Error("Der Shop-Code konnte nicht erstellt werden.");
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

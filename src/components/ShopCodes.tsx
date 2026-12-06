import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Copy, Loader2, Plus, Power } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import {
  createShopGiftVoucher,
  listShopGiftVouchers,
  setShopGiftVoucherActive,
} from "@/lib/shop-vouchers.functions";

type ShopCode = {
  id: string;
  code: string;
  amount: number;
  active: boolean;
  max_uses: number | null;
  used_count: number;
};

type ShopVoucher = {
  id: string;
  code: string;
  initial_cents: number;
  balance_cents: number;
  active: boolean;
};

export function ShopCodes({ creator }: { creator: boolean }) {
  const { user } = useAuth();
  const [codes, setCodes] = useState<ShopCode[]>([]);
  const [code, setCode] = useState("");
  const [amount, setAmount] = useState("10");
  const [maxUses, setMaxUses] = useState("");
  const [voucherCode, setVoucherCode] = useState("");
  const [voucherAmount, setVoucherAmount] = useState("10.00");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingVoucher, setSavingVoucher] = useState(false);
  const [vouchers, setVouchers] = useState<ShopVoucher[]>([]);
  const userId = user?.id;

  const load = useCallback(async () => {
    if (!creator || !userId) return;
    setLoading(true);
    try {
      const [{ data, error }, giftVouchers] = await Promise.all([
        supabase
          .from("discount_codes")
          .select("id,code,amount,active,max_uses,used_count")
          .eq("owner_id", userId)
          .eq("scope", "shop")
          .order("created_at", { ascending: false }),
        listShopGiftVouchers(),
      ]);
      if (error) toast.error("Rabattcodes konnten nicht geladen werden.");
      else setCodes((data ?? []) as ShopCode[]);
      setVouchers(giftVouchers);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Shop-Gutscheine konnten nicht geladen werden.",
      );
    } finally {
      setLoading(false);
    }
  }, [creator, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createCode(event: FormEvent) {
    event.preventDefault();
    if (!userId) return;
    const normalizedCode = code.trim().toUpperCase();
    const discount = Number(amount);
    const cap = maxUses.trim() ? Number(maxUses) : null;
    if (!/^[A-Z0-9-]{3,40}$/.test(normalizedCode)) {
      toast.error("Der Code darf 3–40 Buchstaben, Zahlen oder Bindestriche enthalten.");
      return;
    }
    if (!Number.isInteger(discount) || discount < 1 || discount > 90) {
      toast.error("Der Rabatt muss zwischen 1 und 90 Prozent liegen.");
      return;
    }
    if (cap !== null && (!Number.isInteger(cap) || cap < 1 || cap > 100000)) {
      toast.error("Bitte gib ein gültiges Einlösungslimit an.");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("discount_codes").insert({
      code: normalizedCode,
      owner_id: userId,
      scope: "shop",
      kind: "percent",
      amount: discount,
      max_uses: cap,
    });
    setSaving(false);
    if (error) {
      toast.error(
        error.code === "23505"
          ? "Dieser Code ist bereits vergeben."
          : "Der Shop-Code konnte nicht erstellt werden.",
      );
      return;
    }
    setCode("");
    await load();
    toast.success("Rabattcode erstellt.");
  }

  async function toggle(codeItem: ShopCode) {
    const { error } = await supabase
      .from("discount_codes")
      .update({ active: !codeItem.active })
      .eq("id", codeItem.id)
      .eq("owner_id", userId ?? "");
    if (error) {
      toast.error("Der Status des Rabattcodes konnte nicht geändert werden.");
      return;
    }
    setCodes((items) =>
      items.map((item) => (item.id === codeItem.id ? { ...item, active: !item.active } : item)),
    );
  }

  async function createVoucher(event: FormEvent) {
    event.preventDefault();
    const normalizedCode = voucherCode.trim().toUpperCase();
    const amountCents = Math.round(Number(voucherAmount.replace(",", ".")) * 100);
    if (!/^[A-Z0-9-]{3,40}$/.test(normalizedCode)) {
      toast.error("Der Code darf 3–40 Buchstaben, Zahlen oder Bindestriche enthalten.");
      return;
    }
    if (!Number.isSafeInteger(amountCents) || amountCents < 50 || amountCents > 1_000_000) {
      toast.error("Der Gutscheinwert muss zwischen 0,50 € und 10.000,00 € liegen.");
      return;
    }
    setSavingVoucher(true);
    try {
      await createShopGiftVoucher({ data: { code: normalizedCode, amountCents } });
      setVoucherCode("");
      await load();
      toast.success("Wertgutschein erstellt.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Wertgutschein konnte nicht erstellt werden.",
      );
    } finally {
      setSavingVoucher(false);
    }
  }

  async function toggleVoucher(voucher: ShopVoucher) {
    try {
      await setShopGiftVoucherActive({ data: { id: voucher.id, active: !voucher.active } });
      setVouchers((items) =>
        items.map((item) => (item.id === voucher.id ? { ...item, active: !item.active } : item)),
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Gutscheinstatus konnte nicht geändert werden.",
      );
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Code kopiert.");
    } catch {
      toast.error("Der Code konnte nicht in die Zwischenablage kopiert werden.");
    }
  }

  if (!creator)
    return (
      <p className="mt-8 rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
        Shop-Codes sind für Creator verfügbar.
      </p>
    );

  return (
    <section className="mt-8 space-y-5">
      <form onSubmit={createCode} className="rounded-3xl border border-border bg-card p-5">
        <h2 className="font-display text-xl font-black text-brand-ink">
          Prozent-Rabattcode erstellen
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Der Code gilt nur für Produkte aus deinem Shop.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-semibold text-brand-ink">
            Code
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              maxLength={40}
              required
              className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 font-mono"
            />
          </label>
          <label className="text-sm font-semibold text-brand-ink">
            Rabatt in %
            <input
              type="number"
              min="1"
              max="90"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
              className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3"
            />
          </label>
          <label className="text-sm font-semibold text-brand-ink">
            Max. Einlösungen (optional)
            <input
              type="number"
              min="1"
              max="100000"
              value={maxUses}
              onChange={(event) => setMaxUses(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3"
            />
          </label>
        </div>
        <button
          disabled={saving}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{" "}
          Erstellen
        </button>
      </form>

      <form onSubmit={createVoucher} className="rounded-3xl border border-border bg-card p-5">
        <h2 className="font-display text-xl font-black text-brand-ink">
          Euro-Wertgutschein erstellen
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Creator-finanziert: Einlösungen mindern deinen Auszahlungsbetrag. Restguthaben bleibt für
          den Käufer in deinem Shop verfügbar.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-brand-ink">
            Gutscheincode
            <input
              value={voucherCode}
              onChange={(event) => setVoucherCode(event.target.value.toUpperCase())}
              maxLength={40}
              required
              className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 font-mono"
            />
          </label>
          <label className="text-sm font-semibold text-brand-ink">
            Wert in Euro
            <input
              type="number"
              min="0.50"
              max="10000"
              step="0.01"
              value={voucherAmount}
              onChange={(event) => setVoucherAmount(event.target.value)}
              required
              className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3"
            />
          </label>
        </div>
        <button
          disabled={savingVoucher}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground disabled:opacity-60"
        >
          {savingVoucher ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}{" "}
          Erstellen
        </button>
      </form>

      <div className="rounded-3xl border border-border bg-card p-5">
        <h2 className="font-display text-xl font-black text-brand-ink">
          Deine Shop-Codes & Wertgutscheine
        </h2>
        {loading ? (
          <p className="mt-3 text-sm text-muted-foreground">Lade Codes …</p>
        ) : codes.length === 0 && vouchers.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Du hast noch keine Codes erstellt.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {codes.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-mono font-bold text-brand-ink">
                    {item.code}{" "}
                    <span className="font-sans text-sm text-brand">−{item.amount}%</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {item.used_count}
                    {item.max_uses === null ? "" : ` / ${item.max_uses}`} Einlösungen ·{" "}
                    {item.active ? "Aktiv" : "Inaktiv"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void copy(item.code)}
                    className="inline-flex min-h-10 items-center gap-1 rounded-full border border-border px-3 text-sm"
                  >
                    <Copy className="h-4 w-4" /> Kopieren
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggle(item)}
                    className="inline-flex min-h-10 items-center gap-1 rounded-full border border-border px-3 text-sm"
                  >
                    <Power className="h-4 w-4" /> {item.active ? "Deaktivieren" : "Aktivieren"}
                  </button>
                </div>
              </li>
            ))}
            {vouchers.map((voucher) => (
              <li
                key={voucher.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="font-mono font-bold text-brand-ink">
                    {voucher.code}{" "}
                    <span className="font-sans text-sm text-brand">Wertgutschein</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Restguthaben {(voucher.balance_cents / 100).toFixed(2)} € /{" "}
                    {(voucher.initial_cents / 100).toFixed(2)} € ·{" "}
                    {voucher.active ? "Aktiv" : "Inaktiv"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void copy(voucher.code)}
                    className="inline-flex min-h-10 items-center gap-1 rounded-full border border-border px-3 text-sm"
                  >
                    <Copy className="h-4 w-4" /> Kopieren
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleVoucher(voucher)}
                    className="inline-flex min-h-10 items-center gap-1 rounded-full border border-border px-3 text-sm"
                  >
                    <Power className="h-4 w-4" /> {voucher.active ? "Deaktivieren" : "Aktivieren"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

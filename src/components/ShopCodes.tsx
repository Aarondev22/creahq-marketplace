import { useState } from "react";
import { queryOptions, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, Plus, Ticket, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createShopCode, fetchShopCodes, setShopCodeActive } from "@/lib/shop-codes.functions";

export const shopCodesQuery = queryOptions({
  queryKey: ["my-shop-codes"],
  queryFn: () => fetchShopCodes(),
  staleTime: 0,
});
const euro = (cents: number) =>
  (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });

const MAX_USE_OPTIONS = ["1", "5", "10", "unlimited", "custom"] as const;
const VALID_DAY_OPTIONS = ["unlimited", "7", "30", "90", "365"] as const;

export function ShopCodes({ creator }: { creator: boolean }) {
  const { data } = useSuspenseQuery(shopCodesQuery);
  const client = useQueryClient();
  const create = useServerFn(createShopCode);
  const toggle = useServerFn(setShopCodeActive);
  const [kind, setKind] = useState<"percent" | "credit">("credit");
  const [amount, setAmount] = useState("100");
  const [codeName, setCodeName] = useState("");
  const [maxUsesChoice, setMaxUsesChoice] = useState<(typeof MAX_USE_OPTIONS)[number]>("unlimited");
  const [customMaxUses, setCustomMaxUses] = useState("25");
  const [validDaysChoice, setValidDaysChoice] = useState<(typeof VALID_DAY_OPTIONS)[number]>("unlimited");
  const [busy, setBusy] = useState(false);
  const [changingId, setChangingId] = useState<string | null>(null);

  function changeKind(next: "percent" | "credit") {
    setKind(next);
    setAmount(next === "credit" ? "100" : "10");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsedAmount =
      kind === "credit" ? Math.round(Number(amount) * 100) : Math.round(Number(amount));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      toast.error(kind === "credit" ? "Bitte einen Wert in Euro angeben." : "Bitte einen Rabatt in Prozent angeben.");
      return;
    }
    let maxUses: number | null = null;
    if (maxUsesChoice === "custom") {
      maxUses = Number(customMaxUses);
      if (!Number.isInteger(maxUses) || maxUses < 1) {
        toast.error("Bitte eine ganze Zahl ab 1 für die Einlösungen angeben.");
        return;
      }
    } else if (maxUsesChoice !== "unlimited") {
      maxUses = Number(maxUsesChoice);
    }
    const validDays = validDaysChoice === "unlimited" ? null : Number(validDaysChoice);
    setBusy(true);
    try {
      const created = await create({
        data: {
          kind,
          amount: parsedAmount,
          code: codeName.trim() || undefined,
          maxUses,
          validDays,
        },
      });
      await client.invalidateQueries({ queryKey: shopCodesQuery.queryKey });
      setCodeName("");
      toast.success(`Shop-Code ${created.code} erstellt.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Code konnte nicht erstellt werden.");
    } finally {
      setBusy(false);
    }
  }

  async function change(id: string, type: "percent" | "credit", active: boolean) {
    setChangingId(id);
    try {
      await toggle({ data: { id, kind: type, active } });
      await client.invalidateQueries({ queryKey: shopCodesQuery.queryKey });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Der Code konnte nicht geändert werden.");
    } finally {
      setChangingId(null);
    }
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Code kopiert.");
    } catch {
      toast.error("Kopieren ist hier nicht verfügbar.");
    }
  }

  const issued = [
    ...data.issued.map((voucher) => ({
      id: voucher.id,
      code: voucher.code,
      active: voucher.active,
      type: "credit" as const,
      label: `${euro(voucher.amount_cents)} Wertgutschein · Rest ${euro(voucher.balance_cents)}`,
      usedCount: voucher.used_count,
      maxUses: voucher.max_uses,
      validUntil: voucher.valid_until,
    })),
    ...data.discounts.map((discount) => ({
      id: discount.id,
      code: discount.code,
      active: discount.active,
      type: "percent" as const,
      label: `${discount.amount} % Rabatt`,
      usedCount: discount.used_count,
      maxUses: discount.max_uses,
      validUntil: discount.valid_until,
    })),
  ];

  return (
    <div className="space-y-8">
      <section>
        <h2 className="flex items-center gap-2 text-xl font-bold text-brand-ink">
          <Wallet className="h-5 w-5" />
          Mein Shop-Guthaben
        </h2>
        {data.wallet.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Noch kein Shop-Guthaben vorhanden.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border">
            {data.wallet.map((voucher) => (
              <li key={voucher.id} className="flex flex-wrap justify-between gap-3 py-4">
                <span>
                  {voucher.shop}
                  {!voucher.active && (
                    <span className="ml-2 text-sm text-muted-foreground">pausiert</span>
                  )}
                  {voucher.valid_until && new Date(voucher.valid_until) <= new Date() && (
                    <span className="ml-2 text-sm text-destructive">abgelaufen</span>
                  )}
                </span>
                <strong>{euro(voucher.balance_cents)}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>
      {creator && (
        <section>
          <h2 className="flex items-center gap-2 text-xl font-bold text-brand-ink">
            <Ticket className="h-5 w-5" />
            Codes für meinen Shop
          </h2>
          <form onSubmit={submit} className="mt-4 space-y-4 rounded-3xl border border-border bg-card p-4 sm:p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-semibold text-brand-ink">
                Code-Name <span className="font-normal text-muted-foreground">(leer = automatisch)</span>
                <input
                  value={codeName}
                  onChange={(event) => setCodeName(event.target.value.toUpperCase())}
                  maxLength={40}
                  pattern="[A-Z0-9-]{3,40}"
                  placeholder="z. B. SOMMER-25"
                  className="h-11 rounded-xl border border-border bg-background px-3 font-mono uppercase tracking-wide"
                />
              </label>
              <label className="grid gap-1 text-sm font-semibold text-brand-ink">
                Art
                <select
                  value={kind}
                  onChange={(event) => changeKind(event.target.value === "percent" ? "percent" : "credit")}
                  className="h-11 rounded-xl border border-border bg-background px-3 text-foreground"
                >
                  <option value="credit">Wertgutschein (€)</option>
                  <option value="percent">Rabatt (%)</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm font-semibold text-brand-ink">
                {kind === "credit" ? "Wert in Euro" : "Rabatt in Prozent"}
                <input
                  required
                  type="number"
                  min={kind === "credit" ? "0.01" : "1"}
                  max={kind === "credit" ? "10000" : "100"}
                  step={kind === "credit" ? "0.01" : "1"}
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  className="h-11 rounded-xl border border-border bg-background px-3 text-foreground"
                />
              </label>
              <label className="grid gap-1 text-sm font-semibold text-brand-ink">
                Wie oft einlösbar
                <select
                  value={maxUsesChoice}
                  onChange={(event) => setMaxUsesChoice(event.target.value as (typeof MAX_USE_OPTIONS)[number])}
                  className="h-11 rounded-xl border border-border bg-background px-3 text-foreground"
                >
                  <option value="1">1× einlösbar</option>
                  <option value="5">5× einlösbar</option>
                  <option value="10">10× einlösbar</option>
                  <option value="unlimited">Unbegrenzt</option>
                  <option value="custom">Eigene Zahl …</option>
                </select>
              </label>
              {maxUsesChoice === "custom" && (
                <label className="grid gap-1 text-sm font-semibold text-brand-ink">
                  Eigene Anzahl Einlösungen
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={customMaxUses}
                    onChange={(event) => setCustomMaxUses(event.target.value)}
                    className="h-11 rounded-xl border border-border bg-background px-3 text-foreground"
                  />
                </label>
              )}
              <label className="grid gap-1 text-sm font-semibold text-brand-ink">
                Gültig für
                <select
                  value={validDaysChoice}
                  onChange={(event) => setValidDaysChoice(event.target.value as (typeof VALID_DAY_OPTIONS)[number])}
                  className="h-11 rounded-xl border border-border bg-background px-3 text-foreground"
                >
                  <option value="unlimited">Unbegrenzt</option>
                  <option value="7">7 Tage</option>
                  <option value="30">30 Tage</option>
                  <option value="90">90 Tage</option>
                  <option value="365">1 Jahr</option>
                </select>
              </label>
            </div>
            <Button type="submit" disabled={busy} className="h-11">
              <Plus />
              {busy ? "Wird erstellt …" : "Code erstellen"}
            </Button>
            <p className="text-sm text-muted-foreground">
              Gültig nur für deine Produkte. Wertgutscheine behalten Restguthaben; der Rabatt wird von
              deinem Verkaufspreis abgezogen.
            </p>
          </form>

          {issued.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">Noch keine eigenen Codes erstellt.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {issued.map((code) => {
                const expired = code.validUntil !== null && new Date(code.validUntil) <= new Date();
                const exhausted = code.maxUses !== null && code.usedCount >= code.maxUses;
                return (
                  <li
                    key={code.id}
                    className={`flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4 ${code.active ? "" : "opacity-70"}`}
                  >
                    <div className="min-w-0 flex-1">
                      <code className="break-all text-sm font-bold">{code.code}</code>
                      <p className="mt-1 text-sm text-muted-foreground">{code.label}</p>
                      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        <span>
                          Einlösungen: {code.usedCount} / {code.maxUses ?? "∞"}
                        </span>
                        <span>
                          {code.validUntil
                            ? `Gültig bis ${new Date(code.validUntil).toLocaleDateString("de-DE")}`
                            : "Unbegrenzt gültig"}
                        </span>
                        {expired && <span className="font-bold text-destructive">Abgelaufen</span>}
                        {!expired && exhausted && <span className="font-bold text-gold-foreground">Aufgebraucht</span>}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Code kopieren"
                      title="Code kopieren"
                      onClick={() => void copy(code.code)}
                    >
                      <Copy />
                    </Button>
                    <button
                      type="button"
                      aria-pressed={code.active}
                      disabled={changingId === code.id}
                      onClick={() => void change(code.id, code.type, !code.active)}
                      title={code.active ? "Code pausieren" : "Code aktivieren"}
                      className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold transition disabled:opacity-60 ${
                        code.active
                          ? "bg-success text-success-foreground hover:bg-success/90"
                          : "border-2 border-border bg-surface text-muted-foreground hover:border-brand hover:text-brand-ink"
                      }`}
                    >
                      {code.active ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                      {code.active ? "Aktiv" : "Pausiert"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

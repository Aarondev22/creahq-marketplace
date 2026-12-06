import { useState } from "react";
import { queryOptions, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Plus, Ticket, Wallet } from "lucide-react";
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

export function ShopCodes({ creator }: { creator: boolean }) {
  const { data } = useSuspenseQuery(shopCodesQuery);
  const client = useQueryClient();
  const create = useServerFn(createShopCode);
  const toggle = useServerFn(setShopCodeActive);
  const [kind, setKind] = useState<"percent" | "credit">("credit");
  const [amount, setAmount] = useState("100");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await create({
        data: {
          kind,
          amount: kind === "credit" ? Math.round(Number(amount) * 100) : Number(amount),
        },
      });
      await client.invalidateQueries({ queryKey: shopCodesQuery.queryKey });
      toast.success("Shop-Code erstellt.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Code konnte nicht erstellt werden.");
    } finally {
      setBusy(false);
    }
  }

  async function change(id: string, type: "percent" | "credit", active: boolean) {
    try {
      await toggle({ data: { id, kind: type, active } });
      await client.invalidateQueries({ queryKey: shopCodesQuery.queryKey });
    } catch {
      toast.error("Der Code konnte nicht geändert werden.");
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
          <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm">
              Art
              <select
                value={kind}
                onChange={(event) =>
                  setKind(event.target.value === "percent" ? "percent" : "credit")
                }
                className="h-11 rounded-md border border-border bg-background px-3"
              >
                <option value="credit">Wertgutschein (€)</option>
                <option value="percent">Rabatt (%)</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              {kind === "credit" ? "Wert in Euro" : "Rabatt in Prozent"}
              <input
                required
                type="number"
                min={kind === "credit" ? "0.01" : "1"}
                max={kind === "credit" ? "10000" : "100"}
                step={kind === "credit" ? "0.01" : "1"}
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                className="h-11 w-36 rounded-md border border-border bg-background px-3"
              />
            </label>
            <Button type="submit" disabled={busy} className="h-11">
              <Plus />
              Code erstellen
            </Button>
          </form>
          <p className="mt-3 text-sm text-muted-foreground">
            Gültig nur für deine Produkte. Wertgutscheine behalten Restguthaben; der Rabatt wird von
            deinem Verkaufspreis abgezogen.
          </p>
          <ul className="mt-4 divide-y divide-border">
            {[
              ...data.issued.map((voucher) => ({
                id: voucher.id,
                code: voucher.code,
                active: voucher.active,
                type: "credit" as const,
                label: `${euro(voucher.amount_cents)} · Rest ${euro(voucher.balance_cents)}`,
              })),
              ...data.discounts.map((discount) => ({
                id: discount.id,
                code: discount.code,
                active: discount.active,
                type: "percent" as const,
                label: `${discount.amount} % · ${discount.used_count} Einlösungen`,
              })),
            ].map((code) => (
              <li key={code.id} className="flex flex-wrap items-center gap-3 py-4">
                <div className="min-w-0 flex-1">
                  <code className="break-all text-xs">{code.code}</code>
                  <p className="mt-1 text-sm text-muted-foreground">{code.label}</p>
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
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={code.active}
                    onChange={() => void change(code.id, code.type, !code.active)}
                  />
                  Aktiv
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

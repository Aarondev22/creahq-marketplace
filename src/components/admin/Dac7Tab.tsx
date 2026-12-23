import { Download } from "lucide-react";
import type { Dac7SellerRow } from "@/lib/admin-dashboard.functions";
import { SELLER_TAX_STATUS_LABEL, buildCsv, normalizeSellerTaxStatus } from "@/lib/tax-rules";

function euro(cents: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);
}

export function Dac7Tab({ rows }: { rows: Dac7SellerRow[] }) {
  function exportCsv() {
    const year = new Date().getFullYear();
    const csv = buildCsv(
      ["Jahr", "Handle", "E-Mail", "Verkäufe", "Jahresumsatz in EUR", "Auszahlung in EUR", "Steuerdaten fehlen", "Steuerstatus"],
      rows.map((row) => {
        const status = normalizeSellerTaxStatus(row.taxStatus);
        return [
          year,
          row.handle ? `@${row.handle}` : "",
          row.email ?? "",
          row.salesCount,
          (row.grossCents / 100).toFixed(2).replace(".", ","),
          (row.payoutCents / 100).toFixed(2).replace(".", ","),
          row.missingTaxData ? "ja" : "nein",
          status ? SELLER_TAX_STATUS_LABEL[status] : "",
        ];
      }),
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `dac7-${year}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border p-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-bold text-brand-ink">Finanzamt (DAC7) · {rows.length} meldepflichtig</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Verkäufer mit mehr als 30 bezahlten Verkäufen oder mehr als 2.000 € Vergütung im laufenden Kalenderjahr.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-bold text-primary-foreground"
        >
          <Download className="h-3.5 w-3.5" /> CSV
        </button>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full min-w-[40rem] text-left text-xs">
          <thead className="bg-brand-soft/50 text-muted-foreground">
            <tr>
              <th className="p-3">Handle</th>
              <th className="p-3">E-Mail</th>
              <th className="p-3">Verkäufe</th>
              <th className="p-3">Jahresumsatz</th>
              <th className="p-3">Steuerdaten</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.sellerId} className="border-t border-border">
                <td className="p-3 font-semibold text-brand-ink">{row.handle ? `@${row.handle}` : "–"}</td>
                <td className="p-3 text-muted-foreground">{row.email ?? "fehlt"}</td>
                <td className="p-3 tabular-nums">{row.salesCount}</td>
                <td className="p-3 tabular-nums">{euro(row.grossCents)}</td>
                <td className="p-3">
                  {row.missingTaxData ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-900 dark:bg-amber-500/20 dark:text-amber-100">
                      fehlen
                    </span>
                  ) : (
                    <span className="font-semibold text-brand-ink">
                      {SELLER_TAX_STATUS_LABEL[normalizeSellerTaxStatus(row.taxStatus)!]}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

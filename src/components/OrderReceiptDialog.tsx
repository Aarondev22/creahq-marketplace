import { Printer, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { fetchPlatformTaxMode } from "@/lib/platform-settings.functions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { MyOrderDetail } from "@/lib/orders.functions";
import { buyerProtectionFeeCents } from "@/lib/fees";
import { buildReceiptHtml } from "@/lib/receipt";
import { formatEuro } from "@/lib/format";
import { licenseTypeLabel } from "@/lib/license-pricing";

export function OrderReceiptDialog({
  order,
  buyerEmail,
  open,
  onOpenChange,
}: {
  order: MyOrderDetail;
  buyerEmail: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const productsTotal = order.items.reduce(
    (sum, item) => sum + item.unit_price_cents * item.qty,
    0,
  );
  const tipsTotal = order.items.reduce((sum, item) => sum + item.tip_cents, 0);
  const protection = buyerProtectionFeeCents(productsTotal);
  const { data: platformTaxMode } = useQuery({
    queryKey: ["platform-tax-mode"],
    queryFn: () => fetchPlatformTaxMode(),
    staleTime: 5 * 60 * 1000,
  });

  function printReceipt() {
    const win = window.open("", "_blank", "width=860,height=920");
    if (!win) {
      toast.error("Bitte erlaube Pop-ups, um den Kaufbeleg zu drucken.");
      return;
    }
    win.opener = null;
    win.document.open();
    win.document.write(buildReceiptHtml(order, buyerEmail, {
      invoiceNumber: order.invoice_number,
      platformTaxMode: platformTaxMode ?? "kleinunternehmer",
    }));
    win.document.close();
    win.focus();
    window.setTimeout(() => win.print(), 150);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto rounded-3xl border-border bg-card p-6">
        <DialogHeader className="pr-8">
          <DialogTitle className="font-display text-2xl font-black text-brand-ink">
            Kaufbeleg
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Bestellung #{order.id.slice(0, 8)} · {new Date(order.created_at).toLocaleDateString("de-DE")} · {buyerEmail ?? "Angemeldete:r Käufer:in"}
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 space-y-3">
          {order.items.map((item) => (
            <div key={item.id} className="rounded-2xl border border-border bg-surface p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-brand-ink">{item.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {licenseTypeLabel(item.license_type)}
                    {item.qty > 1 ? ` · ${item.qty}×` : ""}
                  </p>
                  {item.license_key && (
                    <p className="mt-1 break-all font-mono text-xs font-bold text-brand-ink">
                      {item.license_key}
                    </p>
                  )}
                </div>
                <strong className="shrink-0 text-sm text-brand-ink">
                  {formatEuro(item.unit_price_cents * item.qty)}
                </strong>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 space-y-1.5 rounded-2xl border border-border p-4 text-sm">
          {order.discount_cents > 0 && (
            <div className="flex justify-between gap-3 text-muted-foreground">
              <span>Rabatt</span>
              <span>−{formatEuro(order.discount_cents)}</span>
            </div>
          )}
          {order.shop_credit_cents > 0 && (
            <div className="flex justify-between gap-3 text-muted-foreground">
              <span>Shop-Guthaben</span>
              <span>−{formatEuro(order.shop_credit_cents)}</span>
            </div>
          )}
          {order.shipping_cents > 0 && (
            <div className="flex justify-between gap-3 text-muted-foreground">
              <span>Versand</span>
              <span>{formatEuro(order.shipping_cents)}</span>
            </div>
          )}
          {protection > 0 && (
            <div className="flex justify-between gap-3 text-muted-foreground">
              <span>CreaHQ Käuferschutz</span>
              <span>{formatEuro(protection)}</span>
            </div>
          )}
          {tipsTotal > 0 && (
            <div className="flex justify-between gap-3 text-muted-foreground">
              <span>Trinkgeld</span>
              <span>{formatEuro(tipsTotal)}</span>
            </div>
          )}
          <div className="flex justify-between gap-3 border-t border-border pt-2 font-display text-lg font-black text-brand-ink">
            <span>Gesamt</span>
            <span>{formatEuro(order.total_cents)}</span>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={printReceipt}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground hover:opacity-90"
          >
            <Printer className="h-4 w-4" /> Drucken / Als PDF speichern
          </button>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border px-5 text-sm font-bold text-brand-ink"
          >
            <X className="h-4 w-4" /> Schließen
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

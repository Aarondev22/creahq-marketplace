// Workflow: nur @temporalio/workflow, deterministisch, keine echten Aufrufe.
import { proxyActivities } from "@temporalio/workflow";

const {
  applyDiscountToLines,
  calculateCheckoutTotals,
  calculateTipSplit,
  feeForSale,
  splitGrossForTax,
} = proxyActivities({
  startToCloseTimeout: "1 minute",
  retry: {
    initialInterval: "1 second",
    backoffCoefficient: 2,
    maximumAttempts: 5,
  },
});

export async function checkoutAccountingWorkflow(input) {
  const { lines } = await applyDiscountToLines(input.lines, input.discount);
  const totals = await calculateCheckoutTotals(lines, input.shippingCents ?? 0);
  const tipSplit = await calculateTipSplit(totals.totalTipCents, {
    isPro: input.isPro ?? false,
    salesThisMonth: input.salesThisMonth ?? 0,
  });
  const sales = [];
  for (const line of lines) {
    sales.push(
      await feeForSale({
        kind: "digital",
        priceCents: line.unit_price_cents,
        salesThisMonth: input.salesThisMonth ?? 0,
        isPro: input.isPro ?? false,
      }),
    );
  }
  const tax = await splitGrossForTax(totals.totalCents, input.taxMode ?? "kleinunternehmer");
  return { lines, totals, tipSplit, sales, tax };
}

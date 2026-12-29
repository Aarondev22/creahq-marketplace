// Isolierter Test des echten Workflows mit Stand-ins unter echten Namen.
// Keine echten Aktivitäten, keine echten Dienste, kein echtes Server-Datenverzeichnis.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Worker } from "@temporalio/worker";
import { TestWorkflowEnvironment } from "@temporalio/testing";

const TASK_QUEUE = "checkout-accounting";
const workflowsPath = fileURLToPath(new URL("./workflows.mjs", import.meta.url));

test("checkoutAccountingWorkflow retried einen fehlgeschlagenen Schritt genau einmal", async () => {
  const env = await TestWorkflowEnvironment.createLocal({
    server: {
      executable: { type: "cached-download", version: "v1.10.1" },
      startupTimeout: "1 minute",
    },
  });

  try {
    const calls = { tipSplit: 0 };

    // Stand-ins unter den echten Aktivitätsnamen.
    const activities = {
      applyDiscountToLines: async (lines) => ({ lines, discountCents: 0 }),
      calculateCheckoutTotals: async (lines, shippingCents) => {
        const productsTotalCents = lines.reduce(
          (sum, line) => sum + line.unit_price_cents * line.qty,
          0,
        );
        const totalTipCents = lines.reduce((sum, line) => sum + (line.tip_cents ?? 0), 0);
        const protectionFeeCents = Math.round(productsTotalCents * 0.032) + 30;
        return {
          productsTotalCents,
          totalTipCents,
          protectionFeeCents,
          totalCents: productsTotalCents + shippingCents + protectionFeeCents + totalTipCents,
        };
      },
      calculateTipSplit: async (tipCents) => {
        calls.tipSplit += 1;
        if (calls.tipSplit === 1) throw new Error("vorübergehender Fehler (Stand-in)");
        return { creatorShareCents: 450, creahqShareCents: 50, buyerProtectionFeeCents: 0 };
      },
      feeForSale: async (input) => {
        const feeCents = Math.max(60, Math.round(input.priceCents * 0.15) + 40);
        return {
          feeRate: 15,
          feeCents,
          payoutCents: input.priceCents - feeCents,
        };
      },
      splitGrossForTax: async (grossCents) => ({ netCents: grossCents, vatCents: 0 }),
    };

    const worker = await Worker.create({
      connection: env.nativeConnection,
      taskQueue: TASK_QUEUE,
      workflowsPath,
      activities,
    });

    const input = {
      lines: [{ seller_id: "seller-1", unit_price_cents: 1000, qty: 1, tip_cents: 500 }],
      discount: { kind: "percent", amount: 0, ownerId: null, eligibleSellers: ["seller-1"] },
      shippingCents: 0,
      isPro: false,
      salesThisMonth: 0,
      taxMode: "kleinunternehmer",
    };

    const result = await worker.runUntil(
      env.client.workflow.execute("checkoutAccountingWorkflow", {
        taskQueue: TASK_QUEUE,
        workflowId: "checkout-accounting-test",
        args: [input],
      }),
    );

    assert.equal(result.totals.totalCents, 1062 + 500);
    assert.equal(result.tipSplit.creahqShareCents, 50);
    assert.equal(result.sales[0].payoutCents, 810);
    assert.equal(calls.tipSplit, 2);
  } finally {
    await env.teardown();
  }
});

// Starter: startet den Workflow über einen echten Temporal-Client.
// Achtung: Dies führt die echten Aktivitäten aus (hier reine Rechenfunktionen;
// nach dem Verdrahten können das echte Service-Aufrufe sein).
import { Connection, Client } from "@temporalio/client";
import { loadClientConnectConfig } from "@temporalio/envconfig";

const TASK_QUEUE = "checkout-accounting";

async function run() {
  const { connectionOptions, namespace } = loadClientConnectConfig();
  const connection = await Connection.connect(connectionOptions);
  const client = new Client({ connection, namespace });

  const input = {
    lines: [{ seller_id: "seller-1", unit_price_cents: 1000, qty: 1, tip_cents: 500 }],
    discount: {
      kind: "percent",
      amount: 0,
      ownerId: null,
      eligibleSellers: ["seller-1"],
    },
    shippingCents: 0,
    isPro: false,
    salesThisMonth: 0,
    taxMode: "kleinunternehmer",
  };

  const handle = await client.workflow.execute("checkoutAccountingWorkflow", {
    taskQueue: TASK_QUEUE,
    workflowId: `checkout-accounting-${Date.now()}`,
    args: [input],
  });
  console.log(JSON.stringify(handle, null, 2));
  await connection.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

// Worker: führt Workflow und Aktivitäten aus.
import { fileURLToPath } from "node:url";
import { NativeConnection, Worker } from "@temporalio/worker";
import { loadClientConnectConfig } from "@temporalio/envconfig";
import { activities } from "./activities.mjs";

const TASK_QUEUE = "checkout-accounting";

async function run() {
  const workflowsPath = fileURLToPath(new URL("./workflows.mjs", import.meta.url));
  const { connectionOptions, namespace } = loadClientConnectConfig();
  const connection = await NativeConnection.connect(connectionOptions);
  const worker = await Worker.create({
    connection,
    namespace,
    taskQueue: TASK_QUEUE,
    workflowsPath,
    activities,
  });
  console.log(`Worker läuft für Task Queue "${TASK_QUEUE}" (Namespace "${namespace}").`);
  await worker.run();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

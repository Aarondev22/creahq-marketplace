// Lokaler Temporal-Server mit Web UI – nur für die Entwicklung.
// Die Workflow-Historie liegt nur im Speicher und geht beim Beenden verloren.
import { TestWorkflowEnvironment } from "@temporalio/testing";

const env = await TestWorkflowEnvironment.createLocal({
  server: {
    port: 7233,
    ui: true,
    executable: { type: "cached-download", version: "v1.10.1" },
    startupTimeout: "1 minute",
  },
});

console.log("Temporal Web UI: http://localhost:8233");
console.log("Temporal Server: localhost:7233 (Entwicklung, Historie nur im Speicher)");

const keepAlive = setInterval(() => {}, 60000);

async function shutdown() {
  clearInterval(keepAlive);
  await env.teardown();
  process.exit();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

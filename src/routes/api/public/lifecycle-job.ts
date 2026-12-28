import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/lifecycle-job")({
  component: () => null,
});

/**
 * Täglicher Lebenszyklus-Job für Produkte, Pro-Ablauf und Shop-Codes.
 * Aufruf durch einen Zeitplaner (z. B. GitHub Actions, Cloudflare Cron oder
 * cron-job.org) mit Header `x-cron-secret: <LIFECYCLE_JOB_SECRET>` oder
 * `Authorization: Bearer <LIFECYCLE_JOB_SECRET>`.
 */
export async function POST(request: Request) {
  const secret = process.env["LIFECYCLE_JOB_SECRET"] ?? process.env["CRON_SECRET"];
  if (!secret) {
    return new Response("Lifecycle job secret missing", { status: 503 });
  }
  const headerSecret = request.headers.get("x-cron-secret");
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (headerSecret !== secret && bearer !== secret) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { runLifecycleJob } = await import("@/lib/lifecycle-job.server");
  try {
    const summary = await runLifecycleJob();
    return new Response(JSON.stringify({ ok: true, ...summary }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  } catch (error) {
    console.error("[lifecycle-job] failed", error);
    return new Response(JSON.stringify({ ok: false, error: "Lifecycle job failed" }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}

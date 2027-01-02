import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  completeServiceOrder,
  createServiceDeliveryDownloadUrl,
  createServiceDeliveryUpload,
  deliverServiceOrder,
  fetchServiceOrder,
  registerServiceDeliveryFile,
  requestServiceRevision,
  submitServiceBrief,
} from "@/lib/services.functions";
import {
  SERVICE_ORDER_STATUS_LABEL,
  canCompleteService,
  canDeliverService,
  canRequestServiceRevision,
  serviceOrderProgress,
  type ServiceOrderStatus,
} from "@/lib/service-rules";

function formatEuro(cents: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);
}

function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
}

export const Route = createFileRoute("/_authenticated/auftraege/$id")({
  head: () => ({
    meta: [
      { title: "Service-Auftrag — CreaHQ" },
      { name: "description", content: "Briefing, Lieferung, Überarbeitung und Abnahme eines Service-Auftrags." },
    ],
  }),
  component: ServiceOrderPage,
});

function ServiceOrderPage() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const { data: order, isLoading, error } = useQuery({
    queryKey: ["service-order", id],
    queryFn: () => fetchServiceOrder({ data: { id } }),
    staleTime: 0,
  });

  if (isLoading) {
    return <div className="page-shell py-20 text-center text-sm text-muted-foreground">Auftrag wird geladen …</div>;
  }
  if (error) {
    return <div className="page-shell py-20 text-center text-sm text-destructive">{(error as Error).message}</div>;
  }
  if (!order) {
    return (
      <div className="page-shell py-20 text-center">
        <p className="text-sm text-muted-foreground">Auftrag nicht gefunden oder keine Berechtigung.</p>
        <Link to="/dashboard" search={{ tab: "orders" }} className="mt-4 inline-flex text-sm font-bold text-brand hover:underline">
          Zum Dashboard
        </Link>
      </div>
    );
  }

  const status = order.status as ServiceOrderStatus;
  const progress = serviceOrderProgress(status);
  const canDeliver = order.viewerRole === "seller" && canDeliverService(status);
  const canBrief = order.viewerRole === "buyer" && status === "awaiting_brief";
  const canComplete = order.viewerRole === "buyer" && canCompleteService(status);
  const canRevise = order.viewerRole === "buyer" && canRequestServiceRevision({
    status,
    revisionsUsed: order.revisions_used,
    revisionsTotal: order.revisions_total,
  });

  return (
    <main className="page-shell max-w-5xl pb-24 pt-8">
      <Link
        to="/dashboard"
        search={{ tab: "orders" }}
        className="inline-flex items-center gap-2 rounded-full bg-brand-soft px-4 py-2.5 text-sm font-bold text-brand-ink hover:bg-brand hover:text-primary-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Zu meinen Aufträgen
      </Link>

      <header className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand">
            {order.viewerRole === "buyer" ? "Dein Auftrag als Käufer" : "Dein Auftrag als Verkäufer"}
          </p>
          <h1 className="mt-1 font-display text-3xl font-black text-brand-ink sm:text-4xl">{order.listing_title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Paket: {order.package_name} · {formatEuro(order.price_cents)} · {order.delivery_days} Tage Lieferzeit ·{" "}
            {order.revisions_used}/{order.revisions_total} Überarbeitungen genutzt
          </p>
        </div>
        <span className="rounded-full bg-brand-soft px-4 py-2 text-sm font-bold text-brand-ink">
          {SERVICE_ORDER_STATUS_LABEL[status] ?? order.status}
        </span>
      </header>

      <section className="mt-5 rounded-3xl border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-3 text-xs font-bold text-muted-foreground">
          <span>Briefing</span>
          <span>Lieferung</span>
          <span>Überarbeitung</span>
          <span>Abnahme</span>
          <span>Treuhand</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-border">
          <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${Math.min(100, progress * 20)}%` }} />
        </div>
        <div className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
          <span>Fällig: {formatDate(order.due_at)}</span>
          <span>Geliefert: {formatDate(order.delivered_at)}</span>
          <span>Abgenommen: {formatDate(order.completed_at)}</span>
        </div>
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-background px-4 py-3 text-xs leading-5 text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          <span>
            Die CreaHQ-Treuhand schützt beide Seiten: Nach der Abnahme bleibt das Geld 10 Tage für Rückfragen
            gesichert, bevor es dem Verkäufer ausgezahlt wird.
          </span>
        </p>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <section className="rounded-3xl border border-border bg-card p-5">
            <h2 className="flex items-center gap-2 font-display text-xl font-black text-brand-ink">
              <FileText className="h-5 w-5 text-brand" /> Briefing
            </h2>
            {order.brief_submitted_at ? (
              <div className="mt-3 space-y-3">
                {order.requirements.map((req) => (
                  <div key={req.id} className="rounded-2xl bg-background p-3">
                    <p className="text-xs font-bold text-brand-ink">{req.question}</p>
                    <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">
                      {order.brief_answers[req.id] || "—"}
                    </p>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">Übermittelt am {formatDate(order.brief_submitted_at)}</p>
              </div>
            ) : canBrief ? (
              <BriefForm
                orderId={order.id}
                requirements={order.requirements}
                answers={order.brief_answers}
                onDone={() => queryClient.invalidateQueries({ queryKey: ["service-order", id] })}
              />
            ) : (
              <p className="mt-3 rounded-2xl bg-background p-4 text-sm text-muted-foreground">
                Der Käufer hat das Briefing noch nicht ausgefüllt. Die Lieferfrist beginnt erst danach.
              </p>
            )}
          </section>

          <section className="rounded-3xl border border-border bg-card p-5">
            <h2 className="flex items-center gap-2 font-display text-xl font-black text-brand-ink">
              <Upload className="h-5 w-5 text-brand" /> Lieferung
            </h2>
            {order.delivery_note && (
              <div className="mt-3 rounded-2xl bg-background p-3 text-sm text-brand-ink">
                <p className="text-xs font-bold text-muted-foreground">Notiz des Verkäufers</p>
                <p className="mt-1 whitespace-pre-line">{order.delivery_note}</p>
              </div>
            )}
            {order.files.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {order.files.map((file) => (
                  <li key={file.id} className="flex items-center justify-between gap-3 rounded-2xl border border-border p-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-brand-ink">{file.file_name}</p>
                      <p className="text-xs text-muted-foreground">{Math.max(1, Math.round(file.size_bytes / 1024))} KB</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const { url } = await createServiceDeliveryDownloadUrl({ data: { fileId: file.id } });
                          window.open(url, "_blank", "noopener,noreferrer");
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Download fehlgeschlagen.");
                        }
                      }}
                      className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-bold text-brand-ink hover:border-brand hover:text-brand"
                    >
                      <Download className="h-4 w-4" /> Download
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">Noch keine Lieferdateien.</p>
            )}
            {canDeliver && (
              <DeliveryForm
                orderId={order.id}
                onDone={() => queryClient.invalidateQueries({ queryKey: ["service-order", id] })}
              />
            )}
          </section>

          {order.revision_note && (
            <section className="rounded-3xl border border-border bg-card p-5">
              <h2 className="flex items-center gap-2 font-display text-xl font-black text-brand-ink">
                <RefreshCw className="h-5 w-5 text-brand" /> Letzte Überarbeitungsanfrage
              </h2>
              <p className="mt-2 whitespace-pre-line text-sm text-brand-ink">{order.revision_note}</p>
            </section>
          )}

          {canRevise && (
            <RevisionForm
              orderId={order.id}
              remaining={order.revisions_total - order.revisions_used}
              onDone={() => queryClient.invalidateQueries({ queryKey: ["service-order", id] })}
            />
          )}

          {canComplete && (
            <section className="rounded-3xl border border-brand/30 bg-brand-soft/40 p-5">
              <h2 className="font-display text-xl font-black text-brand-ink">Leistung abnehmen</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Bist du zufrieden? Mit der Abnahme startet die 10-tägige Treuhandfrist.
              </p>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await completeServiceOrder({ data: { id: order.id } });
                    toast.success("Auftrag abgenommen.");
                    await queryClient.invalidateQueries({ queryKey: ["service-order", id] });
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Abnahme fehlgeschlagen.");
                  }
                }}
                className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground hover:opacity-90"
              >
                <CheckCircle2 className="h-4 w-4" /> Jetzt abnehmen
              </button>
            </section>
          )}
        </div>

        <aside className="space-y-4">
          <section className="rounded-3xl border border-border bg-card p-5">
            <h2 className="font-display text-lg font-black text-brand-ink">Protokoll</h2>
            <ol className="mt-3 space-y-3">
              {order.events.map((event) => (
                <li key={event.id} className="border-l-2 border-brand/30 pl-3">
                  <p className="text-xs font-bold text-brand-ink">{formatDate(event.created_at)}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{event.body}</p>
                </li>
              ))}
            </ol>
          </section>
          <section className="rounded-3xl border border-border bg-card p-5 text-sm">
            <h2 className="font-display text-lg font-black text-brand-ink">Ablauf</h2>
            <p className="mt-2 flex items-start gap-2 text-muted-foreground">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Nach dem Briefing läuft die Lieferzeit von {order.delivery_days} Tagen. Du kannst bis zu{" "}
                {order.revisions_total} Überarbeitungen anfragen.
              </span>
            </p>
            <Link
              to="/listing/$id"
              params={{ id: order.listing_id }}
              className="mt-3 inline-flex text-xs font-bold text-brand hover:underline"
            >
              Angebot ansehen
            </Link>
          </section>
        </aside>
      </div>
    </main>
  );
}

function BriefForm({
  orderId,
  requirements,
  answers,
  onDone,
}: {
  orderId: string;
  requirements: { id: string; question: string; required: boolean }[];
  answers: Record<string, string>;
  onDone: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => ({ ...answers }));
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      await submitServiceBrief({ data: { id: orderId, answers: values } });
      toast.success("Briefing gesendet. Die Lieferfrist läuft.");
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Briefing konnte nicht gesendet werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-4">
      {requirements.map((req) => (
        <label key={req.id} className="block text-sm font-bold text-brand-ink">
          {req.question}
          {!req.required && <span className="font-normal text-muted-foreground"> (optional)</span>}
          <textarea
            value={values[req.id] ?? ""}
            onChange={(event) => setValues((current) => ({ ...current, [req.id]: event.target.value }))}
            rows={3}
            className="mt-1.5 w-full rounded-2xl border border-border bg-background px-3 py-2 text-sm font-normal text-brand-ink focus:border-brand focus:outline-none"
          />
        </label>
      ))}
      <button
        type="button"
        disabled={busy}
        onClick={submit}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Briefing absenden
      </button>
    </div>
  );
}

function DeliveryForm({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const files = Array.from(inputRef.current?.files ?? []);
    if (note.trim().length < 3) {
      toast.error("Beschreibe kurz, was du lieferst.");
      return;
    }
    setBusy(true);
    try {
      for (const file of files) {
        const upload = await createServiceDeliveryUpload({
          data: { id: orderId, fileName: file.name, fileSize: file.size, contentType: file.type || "application/octet-stream" },
        });
        const { error: uploadError } = await supabase.storage
          .from("service-deliveries")
          .uploadToSignedUrl(upload.path, upload.token, file);
        if (uploadError) throw new Error(`Upload fehlgeschlagen: ${file.name}`);
        await registerServiceDeliveryFile({
          data: { id: orderId, path: upload.path, fileName: file.name, fileSize: file.size },
        });
      }
      await deliverServiceOrder({ data: { id: orderId, note } });
      toast.success("Lieferung übermittelt. Der Käufer kann jetzt prüfen.");
      setNote("");
      if (inputRef.current) inputRef.current.value = "";
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lieferung fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-3 border-t border-border pt-4">
      <label className="block text-sm font-bold text-brand-ink">
        Lieferdateien (optional, max. 1 GB pro Datei)
        <input
          ref={inputRef}
          type="file"
          multiple
          className="mt-1.5 block w-full rounded-2xl border border-border bg-background px-3 py-2 text-sm font-normal text-brand-ink"
        />
      </label>
      <label className="block text-sm font-bold text-brand-ink">
        Liefernotiz
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={3}
          placeholder="Was bekommt der Käufer und wie nutzt er es?"
          className="mt-1.5 w-full rounded-2xl border border-border bg-background px-3 py-2 text-sm font-normal text-brand-ink focus:border-brand focus:outline-none"
        />
      </label>
      <button
        type="button"
        disabled={busy}
        onClick={submit}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Als geliefert markieren
      </button>
    </div>
  );
}

function RevisionForm({ orderId, remaining, onDone }: { orderId: string; remaining: number; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (note.trim().length < 3) {
      toast.error("Beschreibe bitte die gewünschte Änderung.");
      return;
    }
    setBusy(true);
    try {
      await requestServiceRevision({ data: { id: orderId, note } });
      toast.success("Überarbeitung angefragt.");
      setNote("");
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Überarbeitung konnte nicht angefragt werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-border bg-card p-5">
      <h2 className="flex items-center gap-2 font-display text-xl font-black text-brand-ink">
        <RefreshCw className="h-5 w-5 text-brand" /> Überarbeitung anfragen
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">Noch {remaining} von {remaining} verfügbar.</p>
      <textarea
        value={note}
        onChange={(event) => setNote(event.target.value)}
        rows={3}
        placeholder="Was soll geändert werden?"
        className="mt-3 w-full rounded-2xl border border-border bg-background px-3 py-2 text-sm text-brand-ink focus:border-brand focus:outline-none"
      />
      <button
        type="button"
        disabled={busy}
        onClick={submit}
        className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-brand px-5 text-sm font-bold text-brand hover:bg-brand-soft disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Überarbeitung senden
      </button>
    </section>
  );
}

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { PageShell } from "@/components/PageShell";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { sendMessage, startSupportConversation } from "@/lib/chat.functions";

export const Route = createFileRoute("/kontakt")({
  head: () => ({ meta: [{ title: "Kontakt — CreaHQ" }, { name: "description", content: "Schreib uns." }] }),
  component: ContactPage,
});

function ContactPage() {
  const navigate = useNavigate();
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload = {
      name: String(fd.get("name") ?? "").trim(),
      email: String(fd.get("email") ?? "").trim(),
      message: String(fd.get("message") ?? "").trim(),
    };
    if (!payload.name || !payload.email || !payload.message) return;
    setLoading(true);
    let saved = false;
    let chatMessageFailed = false;
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user) {
        let conversationId: string | null = null;
        try {
          conversationId = await startSupportConversation();
        } catch (error) {
          console.warn("Support chat could not be opened; saving contact message without chat.", error);
        }

        if (conversationId) {
          const { error } = await supabase.from("contact_messages").insert({
            ...payload,
            sender_id: auth.user.id,
            conversation_id: conversationId,
          });
          if (error) throw new Error("Deine Nachricht konnte nicht gespeichert werden.");
          saved = true;
          try {
            await sendMessage(conversationId, payload.message);
          } catch (error) {
            chatMessageFailed = true;
            console.warn("Contact message was saved, but its support chat message could not be sent.", error);
            toast.warning("Deine Nachricht ist angekommen. Du kannst im Support-Chat nachsehen.");
          }
          setSent(true);
          await navigate({ to: "/nachrichten", search: { c: conversationId, offer: undefined } });
        } else {
          // Kein Support-Chat verfügbar (z. B. einziger Admin schreibt selbst): Nachricht trotzdem ans Admin-Panel senden.
          const { error } = await supabase.from("contact_messages").insert({
            ...payload,
            sender_id: auth.user.id,
            conversation_id: null,
          });
          if (error) throw new Error("Deine Nachricht konnte nicht gespeichert werden.");
          saved = true;
          setSent(true);
        }
      } else {
        const { error } = await supabase.from("contact_messages").insert(payload);
        if (error) throw new Error("Konnte nicht speichern — versuch's per E-Mail.");
        saved = true;
        setSent(true);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Deine Nachricht konnte nicht gesendet werden.");
    } finally {
      setLoading(false);
    }
    if (saved && !chatMessageFailed) toast.success("Nachricht angekommen!");
  }

  return (
    <PageShell eyebrow="Kontakt" title="Sag Hallo." lead="Bug, Idee, Kooperation oder einfach hi sagen — wir antworten.">
      {sent ? (
        <div className="rounded-3xl border border-brand/30 bg-brand-soft/50 p-6 text-center">
          <p className="font-display text-xl font-black text-brand-ink">Danke, ist angekommen!</p>
          <p className="mt-1 text-sm text-muted-foreground">Deine Nachricht ist bei uns angekommen. Wir melden uns über die angegebene E-Mail-Adresse.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="not-prose space-y-4">
          <p className="rounded-2xl bg-brand-soft/50 p-3 text-sm text-brand-ink">
            Wenn du angemeldet bist, erscheint deine Nachricht zusätzlich als Support-Chat. Ohne Konto antworten wir an deine E-Mail-Adresse.
          </p>
          <Field label="Dein Name" name="name" required />
          <Field label="E-Mail" name="email" type="email" required />
          <div>
            <label className="mb-1 block text-sm font-semibold text-brand-ink">Nachricht</label>
            <textarea name="message" required rows={6} maxLength={4000} className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm focus:border-brand focus:outline-none" />
          </div>
          <button disabled={loading} className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-bold text-primary-foreground brand-glow hover:scale-105 transition-transform disabled:opacity-60">
            {loading ? "Schicke …" : "Schicken"}
          </button>
        </form>
      )}
      <p className="mt-8 text-sm text-muted-foreground">
        Oder direkt per E-Mail: <a href="mailto:supportcreahq@gmail.com">supportcreahq@gmail.com</a>
      </p>
    </PageShell>
  );
}

function Field({ label, name, type = "text", required }: { label: string; name: string; type?: string; required?: boolean }) {
  return (
    <div>
      <label htmlFor={name} className="mb-1 block text-sm font-semibold text-brand-ink">{label}</label>
      <input id={name} name={name} type={type} required={required} maxLength={type === "email" ? 255 : 100} className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm focus:border-brand focus:outline-none" />
    </div>
  );
}

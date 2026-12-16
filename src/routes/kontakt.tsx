import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Check, Copy, Mail } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { sendMessage, startSupportConversation } from "@/lib/chat.functions";

const SUPPORT_EMAIL = "supportcreahq@gmail.com";

function isMissingContactColumn(error: { code?: string; message?: string }) {
  const message = (error.message ?? "").toLowerCase();
  return (error.code === "42703" || error.code === "PGRST204") && /sender_id|conversation_id/.test(message);
}

export const Route = createFileRoute("/kontakt")({
  head: () => ({ meta: [{ title: "Kontakt — CreaHQ" }, { name: "description", content: "Schreib uns." }] }),
  component: ContactPage,
});

function ContactPage() {
  const navigate = useNavigate();
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [prefilled, setPrefilled] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name,handle")
        .eq("id", auth.user.id)
        .maybeSingle();
      if (!active) return;
      const metadata = (auth.user.user_metadata ?? {}) as { full_name?: unknown; name?: unknown };
      const metadataName =
        (typeof metadata.full_name === "string" && metadata.full_name.trim()) ||
        (typeof metadata.name === "string" && metadata.name.trim()) ||
        "";
      const profileName = profile?.display_name?.trim() || "";
      const handleName = profile?.handle ? `@${profile.handle}` : "";
      setName(profileName || metadataName || handleName);
      setEmail(auth.user.email ?? "");
      setPrefilled(true);
    })().catch((error: unknown) => {
      console.warn("Kontaktdaten konnten nicht vorausgefüllt werden.", error);
    });
    return () => {
      active = false;
    };
  }, []);

  async function copySupportEmail() {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      toast.success(`E-Mail-Adresse kopiert: ${SUPPORT_EMAIL}`);
    } catch {
      toast.error("Kopieren war nicht möglich. Bitte die Adresse manuell kopieren.");
    }
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload = {
      name: name.trim(),
      email: email.trim(),
      message: message.trim(),
    };
    if (!payload.name || !payload.email || !payload.message) {
      toast.error("Bitte Name, E-Mail und Nachricht ausfüllen.");
      return;
    }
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

        const extra = { sender_id: auth.user.id, conversation_id: conversationId };
        const firstAttempt = await supabase.from("contact_messages").insert({ ...payload, ...extra });
        let saveError = firstAttempt.error;
        if (saveError && isMissingContactColumn(saveError)) {
          // Live-Datenbank hat die Chat-Spalten noch nicht: Nachricht ohne Verknüpfung speichern.
          const fallback = await supabase.from("contact_messages").insert(payload);
          saveError = fallback.error;
        }
        if (saveError) throw new Error("Deine Nachricht konnte nicht gespeichert werden.");
        saved = true;

        if (conversationId) {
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
      <div className="not-prose mb-6 flex flex-col gap-3 rounded-3xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
            <Mail className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-brand-ink">Lieber direkt per E-Mail?</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Ein Klick kopiert die Adresse. Alternativ öffnest du dein Mailprogramm:
              {" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-brand underline underline-offset-2">
                {SUPPORT_EMAIL}
              </a>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void copySupportEmail()}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-brand/40 bg-brand-soft/50 px-4 text-xs font-bold text-brand-ink transition-colors hover:border-brand hover:bg-brand-soft"
        >
          {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
          E-Mail schreiben ({SUPPORT_EMAIL})
        </button>
      </div>

      {sent ? (
        <div className="rounded-3xl border border-brand/30 bg-brand-soft/50 p-6 text-center">
          <p className="font-display text-xl font-black text-brand-ink">Danke, ist angekommen!</p>
          <p className="mt-1 text-sm text-muted-foreground">Deine Nachricht ist bei uns angekommen. Wir melden uns über die angegebene E-Mail-Adresse.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="not-prose space-y-4">
          <p className="rounded-2xl bg-brand-soft/50 p-3 text-sm text-brand-ink">
            {prefilled
              ? "Name und E-Mail wurden aus deinem Profil übernommen. Du kannst sie ändern und direkt deine Nachricht schreiben."
              : "Wenn du angemeldet bist, erscheint deine Nachricht zusätzlich als Support-Chat. Ohne Konto antworten wir an deine E-Mail-Adresse."}
          </p>
          <Field label="Dein Name" name="name" required value={name} onChange={setName} />
          <Field label="E-Mail" name="email" type="email" required value={email} onChange={setEmail} />
          <div>
            <label htmlFor="message" className="mb-1 block text-sm font-semibold text-brand-ink">Nachricht</label>
            <textarea
              id="message"
              name="message"
              required
              rows={6}
              maxLength={4000}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm focus:border-brand focus:outline-none"
            />
          </div>
          <button disabled={loading} className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-bold text-primary-foreground brand-glow hover:scale-105 transition-transform disabled:opacity-60">
            {loading ? "Schicke …" : "Schicken"}
          </button>
        </form>
      )}
      <p className="mt-8 text-sm text-muted-foreground">
        Oder direkt per E-Mail: <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-brand underline underline-offset-2">{SUPPORT_EMAIL}</a>
      </p>
    </PageShell>
  );
}

function Field({
  label,
  name,
  type = "text",
  required,
  value,
  onChange,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label htmlFor={name} className="mb-1 block text-sm font-semibold text-brand-ink">{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        required={required}
        maxLength={type === "email" ? 255 : 100}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm focus:border-brand focus:outline-none"
      />
    </div>
  );
}

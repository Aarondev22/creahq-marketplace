import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Check, Copy, Mail } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { sendMessage, startSupportConversation } from "@/lib/chat.functions";
import { submitContactMessage } from "@/lib/contact.functions";
import { CONTACT_TOPICS, normalizeContactTopic, type ContactTopic } from "@/lib/contact-rules";
import { runContactAiReply } from "@/lib/ai.functions";

const SUPPORT_EMAIL = "supportcreahq@gmail.com";

export const Route = createFileRoute("/kontakt")({
  validateSearch: (search: Record<string, unknown>): { topic?: string } => {
    const topic = typeof search.topic === "string" ? search.topic : undefined;
    return topic ? { topic } : {};
  },
  head: () => ({
    meta: [
      { title: "Kontakt — CreaHQ" },
      { name: "description", content: "Schreib dem CreaHQ-Support: Fragen zu Käufen, Auszahlungen, Produkten oder deinem Shop." },
      { property: "og:title", content: "Kontakt — CreaHQ" },
      { property: "og:description", content: "Fragen zu Käufen, Auszahlungen oder deinem Shop? Schreib uns." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ContactPage,
});

function ContactPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [topic, setTopic] = useState<ContactTopic>(() => normalizeContactTopic(search.topic));
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [handleName, setHandleName] = useState("");
  const [copied, setCopied] = useState(false);
  const [website, setWebsite] = useState("");
  const [startedAt] = useState(() => Date.now());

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
      const profileHandle = profile?.handle ? `@${profile.handle}` : "";
      setName(profileName || metadataName || profileHandle);
      setEmail(auth.user.email ?? "");
      setHandleName(profileHandle);
      setLoggedIn(true);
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
    // Angemeldet: Name und E-Mail kommen fest aus dem Konto, nicht aus Eingabefeldern.
    let authEmail = email.trim();
    let accountName = name.trim();
    if (loggedIn) {
      const { data: auth } = await supabase.auth.getUser();
      authEmail = auth.user?.email ?? "";
      accountName = accountName || (handleName ? handleName.replace(/^@/, "") : "CreaHQ-Konto");
      if (!authEmail) {
        toast.error("Deine Konto-E-Mail konnte nicht geladen werden. Bitte melde dich erneut an.");
        return;
      }
    }
    const payload = {
      name: accountName,
      email: authEmail,
      message: message.trim(),
      topic,
    };
    if (!payload.name || !payload.email || !payload.message) {
      toast.error(loggedIn ? "Bitte eine Nachricht schreiben." : "Bitte Name, E-Mail und Nachricht ausfüllen.");
      return;
    }
    setLoading(true);
    let saved = false;
    let chatMessageFailed = false;
    try {
      const { data: auth } = await supabase.auth.getUser();
      let conversationId: string | null = null;
      if (auth.user) {
        try {
          conversationId = await startSupportConversation();
        } catch (error) {
          console.warn("Support chat could not be opened; saving contact message without chat.", error);
        }
      }

      const result = await submitContactMessage({
        data: {
          ...payload,
          website,
          startedAt,
          conversationId,
        },
      });
      saved = true;
      const savedConversationId = result.conversationId;
      if (savedConversationId) {
        let chatMessageSent = false;
        try {
          await sendMessage(savedConversationId, payload.message);
          chatMessageSent = true;
        } catch (error) {
          chatMessageFailed = true;
          console.warn("Contact message was saved, but its support chat message could not be sent.", error);
          toast.warning("Deine Nachricht ist angekommen. Du kannst im Support-Chat nachsehen.");
        }
        if (chatMessageSent && result.messageId) {
          void runContactAiReply({ data: { contactMessageId: result.messageId } }).catch((error) =>
            console.warn("AI contact reply skipped.", error),
          );
        }
        setSent(true);
        await navigate({ to: "/nachrichten", search: { c: savedConversationId, offer: undefined } });
      } else {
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
          <h2 className="font-display text-xl font-black text-brand-ink">Danke, ist angekommen!</h2>
          <p className="mt-1 text-sm text-muted-foreground">Deine Nachricht ist bei uns angekommen. Wir melden uns über die angegebene E-Mail-Adresse.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="not-prose space-y-4">
          <p className="rounded-2xl bg-brand-soft/50 p-3 text-sm text-brand-ink">
            {loggedIn
              ? "Du schreibst mit deinem CreaHQ-Konto. Deine Nachricht landet zusätzlich im Support-Chat."
              : "Wenn du angemeldet bist, erscheint deine Nachricht zusätzlich als Support-Chat. Ohne Konto antworten wir an deine E-Mail-Adresse."}
          </p>
          <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", width: 1, height: 1, overflow: "hidden" }}>
            <label htmlFor="website">Website</label>
            <input
              id="website"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
          </div>
          {loggedIn ? (
            <div className="rounded-2xl border border-border bg-card px-4 py-3">
              <span className="mb-1 block text-sm font-semibold text-brand-ink">Dein Konto</span>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-brand-ink">{name || handleName || "CreaHQ-Konto"}</span>
                {handleName && (
                  <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-bold text-brand">{handleName}</span>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Wir antworten an die E-Mail-Adresse deines Kontos. Name und Handle kommen aus deinem Profil.
              </p>
            </div>
          ) : (
            <>
              <Field label="Dein Name" name="name" required value={name} onChange={setName} />
              <Field label="E-Mail" name="email" type="email" required value={email} onChange={setEmail} />
            </>
          )}
          <div>
            <label htmlFor="topic" className="mb-1 block text-sm font-semibold text-brand-ink">Anliegen</label>
            <select
              id="topic"
              name="topic"
              value={topic}
              onChange={(event) => setTopic(normalizeContactTopic(event.target.value))}
              className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm focus:border-brand focus:outline-none"
            >
              {CONTACT_TOPICS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            {topic === "anfrage" && (
              <p className="mt-2 rounded-2xl bg-brand-soft/60 px-3 py-2 text-xs text-brand-ink">
                Tarif- und Extra-Anfragen werden bei uns als wichtig markiert und schneller bearbeitet.
              </p>
            )}
          </div>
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

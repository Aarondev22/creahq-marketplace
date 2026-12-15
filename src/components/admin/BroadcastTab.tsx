import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Search, Send, Users } from "lucide-react";
import {
  listAdminBroadcasts,
  searchUsers,
  sendAdminMessage,
  sendAdminBroadcast,
  type AdminBroadcast,
  type AdminUser,
} from "@/lib/admin.functions";

type Audience = "all" | "seller" | "pro" | "verified";

const AUDIENCES: { value: Audience; label: string }[] = [
  { value: "all", label: "Alle" },
  { value: "seller", label: "Nur Verkäufer" },
  { value: "pro", label: "Nur Pro" },
  { value: "verified", label: "Nur Verifizierte" },
];

function audienceLabel(value: string) {
  return AUDIENCES.find((a) => a.value === value)?.label ?? value;
}

export function BroadcastTab() {
  const findUsers = useServerFn(searchUsers);
  const messageUser = useServerFn(sendAdminMessage);
  const broadcast = useServerFn(sendAdminBroadcast);
  const getBroadcasts = useServerFn(listAdminBroadcasts);

  const [mode, setMode] = useState<"single" | "bulk">("single");

  const [q, setQ] = useState("");
  const [submittedQ, setSubmittedQ] = useState("");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sendingTo, setSendingTo] = useState<string | null>(null);

  const [audience, setAudience] = useState<Audience>("all");
  const [title, setTitle] = useState("");
  const [bulkBody, setBulkBody] = useState("");
  const [bulkSending, setBulkSending] = useState(false);
  const [history, setHistory] = useState<AdminBroadcast[]>([]);

  useEffect(() => {
    const t = setTimeout(() => setSubmittedQ(q), 350);
    return () => clearTimeout(t);
  }, [q]);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      setUsers(await findUsers({ data: { q: submittedQ } }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nutzer konnten nicht geladen werden.");
    } finally {
      setUsersLoading(false);
    }
  }, [findUsers, submittedQ]);

  const loadHistory = useCallback(async () => {
    try {
      setHistory(await getBroadcasts());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Verlauf konnte nicht geladen werden.");
    }
  }, [getBroadcasts]);

  useEffect(() => {
    if (mode === "single") void loadUsers();
    else void loadHistory();
  }, [mode, loadUsers, loadHistory]);

  async function sendSingle(userId: string) {
    const body = drafts[userId]?.trim();
    if (!body || sendingTo) return;
    setSendingTo(userId);
    try {
      await messageUser({ data: { userId, body } });
      setDrafts((current) => ({ ...current, [userId]: "" }));
      toast.success("Nachricht im Chat des Nutzers gesendet.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nachricht konnte nicht gesendet werden.");
    } finally {
      setSendingTo(null);
    }
  }

  async function sendBulk(event: React.FormEvent) {
    event.preventDefault();
    if (bulkSending) return;
    setBulkSending(true);
    try {
      const result = await broadcast({ data: { audience, title, body: bulkBody } });
      setTitle("");
      setBulkBody("");
      toast.success(`Massen-Nachricht an ${result.recipients} Nutzer zugestellt.`);
      await loadHistory();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Massen-Nachricht konnte nicht gesendet werden.");
    } finally {
      setBulkSending(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setMode("single")}
          aria-pressed={mode === "single"}
          className={`min-h-10 flex-1 rounded-full px-3 text-xs font-bold ${mode === "single" ? "bg-brand text-primary-foreground" : "border border-border text-muted-foreground"}`}
        >
          Einzelnem Nutzer schreiben
        </button>
        <button
          type="button"
          onClick={() => setMode("bulk")}
          aria-pressed={mode === "bulk"}
          className={`min-h-10 flex-1 rounded-full px-3 text-xs font-bold ${mode === "bulk" ? "bg-brand text-primary-foreground" : "border border-border text-muted-foreground"}`}
        >
          Massen-Nachricht
        </button>
      </div>

      {mode === "single" ? (
        <div className="space-y-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadUsers();
            }}
            className="flex gap-2"
          >
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Name oder Handle suchen …"
                className="min-h-11 w-full rounded-full border border-border bg-background pl-9 pr-4 text-sm focus:border-brand focus:outline-none"
              />
            </div>
            <button type="submit" className="min-h-11 rounded-full bg-brand px-4 text-sm font-bold text-primary-foreground">Suchen</button>
          </form>
          {usersLoading ? (
            <div className="h-16 animate-pulse rounded-2xl bg-brand-soft/50" />
          ) : users.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">Keine Nutzer:innen gefunden.</p>
          ) : (
            <ul className="space-y-2">
              {users.map((u) => (
                <li key={u.id} className="rounded-2xl border border-border p-3">
                  <p className="text-sm font-bold text-brand-ink">{u.display_name ?? "Ohne Namen"}</p>
                  <p className="text-xs text-muted-foreground">@{u.handle ?? "—"} · {u.roles.join(", ") || "buyer"}</p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void sendSingle(u.id);
                    }}
                    className="mt-2 flex gap-2"
                  >
                    <input
                      value={drafts[u.id] ?? ""}
                      onChange={(e) => setDrafts((current) => ({ ...current, [u.id]: e.target.value }))}
                      placeholder="Nachricht schreiben …"
                      maxLength={4000}
                      className="min-h-11 min-w-0 flex-1 rounded-full border border-border bg-background px-4 text-sm focus:border-brand focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sendingTo === u.id || !drafts[u.id]?.trim()}
                      aria-label={`Nachricht an ${u.display_name ?? u.handle ?? "Nutzer"} senden`}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand text-primary-foreground disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <form onSubmit={sendBulk} className="space-y-3 rounded-2xl border border-border p-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Zielgruppe</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {AUDIENCES.map((a) => (
                  <button
                    key={a.value}
                    type="button"
                    onClick={() => setAudience(a.value)}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold ${audience === a.value ? "bg-brand text-primary-foreground" : "border border-border text-muted-foreground"}`}
                  >
                    <Users className="h-3.5 w-3.5" /> {a.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Betreff
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                required
                placeholder="z. B. Neues Feature live"
                className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm normal-case text-brand-ink focus:border-brand focus:outline-none"
              />
            </label>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Nachricht
              <textarea
                value={bulkBody}
                onChange={(e) => setBulkBody(e.target.value)}
                maxLength={4000}
                required
                rows={4}
                placeholder="Der Inhalt der Nachricht …"
                className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm normal-case text-brand-ink focus:border-brand focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={bulkSending || !title.trim() || !bulkBody.trim()}
              className="min-h-11 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground disabled:opacity-50"
            >
              {bulkSending ? "Wird gesendet …" : "An alle in der Zielgruppe senden"}
            </button>
          </form>

          <div className="rounded-2xl border border-border">
            <p className="border-b border-border bg-brand-soft/50 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Frühere Sendungen</p>
            {history.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">Noch keine Massen-Nachrichten gesendet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {history.map((item) => (
                  <li key={item.id} className="px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-bold text-brand-ink">{item.title}</p>
                      <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand-ink">
                        {item.recipient_count} Empfänger
                      </span>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{audienceLabel(item.audience)} · {new Date(item.created_at).toLocaleString("de-DE")}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

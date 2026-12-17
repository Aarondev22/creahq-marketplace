import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Check, MessageSquare, Search, Send, UserRound, Users, X } from "lucide-react";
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
  const parts = value.split(",").filter(Boolean);
  if (!parts.length) return value;
  return parts
    .map((part) =>
      part === "custom"
        ? "Bestimmte Nutzer"
        : AUDIENCES.find((a) => a.value === part)?.label ?? part,
    )
    .join(" + ");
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
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  const [audiences, setAudiences] = useState<Audience[]>([]);
  const [customOpen, setCustomOpen] = useState(false);
  const [selectedUsers, setSelectedUsers] = useState<AdminUser[]>([]);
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
    if (mode === "single" || customOpen) void loadUsers();
    if (mode === "bulk") void loadHistory();
  }, [mode, customOpen, loadUsers, loadHistory]);

  function toggleAudience(value: Audience) {
    if (value === "all") {
      if (audiences.includes("all")) setAudiences([]);
      else {
        setAudiences(["all"]);
        setCustomOpen(false);
        setSelectedUsers([]);
      }
      return;
    }
    setAudiences((current) => {
      const withoutAll = current.filter((item) => item !== "all");
      return withoutAll.includes(value)
        ? withoutAll.filter((item) => item !== value)
        : [...withoutAll, value];
    });
  }

  function toggleCustom() {
    if (customOpen) {
      setCustomOpen(false);
      setSelectedUsers([]);
    } else {
      setCustomOpen(true);
      setAudiences((current) => current.filter((item) => item !== "all"));
    }
  }

  function toggleSelectedUser(user: AdminUser) {
    setSelectedUsers((current) =>
      current.some((item) => item.id === user.id)
        ? current.filter((item) => item.id !== user.id)
        : [...current, user],
    );
  }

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

  const selectedUserIds = customOpen ? selectedUsers.map((user) => user.id) : [];
  const canSendBulk = audiences.length > 0 || selectedUserIds.length > 0;

  async function sendBulk(event: React.FormEvent) {
    event.preventDefault();
    if (bulkSending) return;
    if (!canSendBulk) {
      toast.error("Bitte wähle mindestens eine Zielgruppe oder bestimmte Nutzer aus.");
      return;
    }
    setBulkSending(true);
    try {
      const result = await broadcast({
        data: { audiences, userIds: selectedUserIds, title, body: bulkBody },
      });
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
                  <div className="flex items-start gap-3">
                    <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-black text-brand-ink">
                      {(u.display_name ?? u.handle ?? "?").slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-brand-ink">{u.display_name ?? "Ohne Namen"}</p>
                      <p className="truncate text-xs text-muted-foreground">@{u.handle ?? "—"} · {u.roles.join(", ") || "buyer"}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedUserId((current) => (current === u.id ? null : u.id))}
                      aria-expanded={expandedUserId === u.id}
                      className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-bold text-brand-ink hover:border-brand hover:text-brand"
                    >
                      <MessageSquare className="h-3.5 w-3.5" /> Nachricht senden
                    </button>
                  </div>
                  {expandedUserId === u.id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void sendSingle(u.id);
                      }}
                      className="mt-2 flex gap-2"
                    >
                      <input
                        autoFocus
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
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <form onSubmit={sendBulk} className="space-y-3 rounded-2xl border border-border p-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Zielgruppe (mehrere möglich)
              </span>
              <div className="-mx-1 mt-1.5 flex snap-x gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {AUDIENCES.map((a) => {
                  const selected = audiences.includes(a.value);
                  return (
                    <button
                      key={a.value}
                      type="button"
                      onClick={() => toggleAudience(a.value)}
                      aria-pressed={selected}
                      className={`inline-flex min-h-10 shrink-0 snap-start items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-bold transition ${
                        selected
                          ? "border-brand bg-brand text-primary-foreground shadow-sm"
                          : "border-border bg-card text-muted-foreground hover:border-brand/50 hover:text-foreground"
                      }`}
                    >
                      {selected ? <Check className="h-3.5 w-3.5" /> : <Users className="h-3.5 w-3.5" />}
                      {a.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={toggleCustom}
                  aria-pressed={customOpen}
                  className={`inline-flex min-h-10 shrink-0 snap-start items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-bold transition ${
                    customOpen
                      ? "border-brand bg-brand text-primary-foreground shadow-sm"
                      : "border-border bg-card text-muted-foreground hover:border-brand/50 hover:text-foreground"
                  }`}
                >
                  {customOpen ? <Check className="h-3.5 w-3.5" /> : <UserRound className="h-3.5 w-3.5" />}
                  Bestimmte Nutzer
                </button>
              </div>
            </div>

            {customOpen && (
              <div className="rounded-2xl border border-border bg-surface p-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Nutzer suchen und auswählen …"
                    className="min-h-10 w-full rounded-full border border-border bg-background pl-9 pr-4 text-sm focus:border-brand focus:outline-none"
                  />
                </div>
                {selectedUsers.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedUsers.map((user) => (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => toggleSelectedUser(user)}
                        className="inline-flex min-h-8 items-center gap-1 rounded-full bg-brand px-2.5 text-[11px] font-bold text-primary-foreground"
                      >
                        {user.display_name ?? user.handle ?? "Nutzer"}
                        <X className="h-3 w-3" />
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                  {usersLoading ? (
                    <div className="h-10 animate-pulse rounded-xl bg-brand-soft/50" />
                  ) : users.length === 0 ? (
                    <p className="py-3 text-center text-xs text-muted-foreground">Keine Nutzer:innen gefunden.</p>
                  ) : (
                    users.map((u) => {
                      const selected = selectedUsers.some((item) => item.id === u.id);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => toggleSelectedUser(u)}
                          aria-pressed={selected}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                            selected
                              ? "border-brand bg-brand/10 text-brand-ink"
                              : "border-transparent hover:bg-card"
                          }`}
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-bold text-brand-ink">{u.display_name ?? "Ohne Namen"}</span>
                            <span className="block truncate text-muted-foreground">@{u.handle ?? "—"} · {u.roles.join(", ") || "buyer"}</span>
                          </span>
                          <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${selected ? "border-brand bg-brand text-primary-foreground" : "border-border"}`}>
                            {selected && <Check className="h-3.5 w-3.5" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {selectedUsers.length} Nutzer ausgewählt
                </p>
              </div>
            )}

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
              disabled={bulkSending || !title.trim() || !bulkBody.trim() || !canSendBulk}
              className="min-h-11 w-full rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground disabled:opacity-50"
            >
              {bulkSending
                ? "Wird gesendet …"
                : audiences.length === 1 && audiences[0] === "all" && selectedUserIds.length === 0
                  ? "An alle senden"
                  : `An Zielgruppe senden${selectedUserIds.length ? ` (${selectedUserIds.length} bestimmte Nutzer)` : ""}`}
            </button>
            {!canSendBulk && (
              <p className="text-[11px] font-semibold text-amber-700">
                Wähle mindestens eine Zielgruppe oder bestimmte Nutzer aus.
              </p>
            )}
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

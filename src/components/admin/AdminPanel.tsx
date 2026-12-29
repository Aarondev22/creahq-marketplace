import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  X,
  GripHorizontal,
  Flag,
  ShieldCheck,
  Users,
  Package,
  TicketCheck,
  Bot,
  BadgeCheck,
  ExternalLink,
  LockKeyhole,
  MessageSquare,
  Clock3,
  ShoppingBag,
  Send,
  LayoutList,
  Mail,
  Check,
  ChevronLeft,
  ChevronRight,
  Landmark,
  Percent,
  Rocket,
} from "lucide-react";
import {
  listReports,
  resolveReport,
  sendAdminMessage,
  listModerationQueue,
  moderateListing,
  searchUsers,
  banUser,
  setUserPro,
  pauseUser,
  clearUserPause,
  warnUser,
  warnListing,
  listAllListings,
  bulkModerateListings,
  pauseListing,
  type AdminListingFull,
  type AdminReport,
  type AdminListing,
  type AdminUser,
  listContactMessages,
  markContactMessageHandled,
  prepareContactReply,
  type AdminContactMessage,
  listEscalatedDisputes,
  replyToOrderDispute,
  type AdminEscalatedDispute,
  listRedeemCodes,
  createRedeemCode,
  deleteRedeemCode,
  type AdminRedeemCode,
  deleteListingAdmin,
} from "@/lib/admin.functions";
import { reportReasonLabel } from "@/lib/reports";
import type { ContactStatus } from "@/lib/contact-rules";
import { PRODUCT_CATEGORIES } from "@/lib/categories";
import { runReportAiTriage, runDisputeAiTriage } from "@/lib/ai.functions";
import { ShowcaseTab } from "@/components/admin/ShowcaseTab";
import { AiAutopilotSettings } from "@/components/admin/AiAutopilotSettings";
import { BroadcastTab } from "@/components/admin/BroadcastTab";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TaxSettingsTab } from "@/components/admin/TaxSettingsTab";
import { Dac7Tab } from "@/components/admin/Dac7Tab";
import { PlatformLaunchSettings } from "@/components/admin/PlatformLaunchSettings";
import { fetchDac7Report, type Dac7SellerRow } from "@/lib/admin-dashboard.functions";

type Tab = "reports" | "queue" | "products" | "users" | "contact" | "disputes" | "codes" | "ai" | "news" | "post" | "tax" | "launch" | "dac7";
const POS_KEY = "creahq.adminPanel.pos";
const SIZE_KEY = "creahq.adminPanel.size";
const PRODUCT_PAGE_SIZE = 25;

function formatModerationTime(value: string | null | undefined) {
  if (!value) return "Nicht moderiert";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Nicht moderiert";
  return `Moderiert: ${date.toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}`;
}

function pauseIsActive(pausedUntil: string | null | undefined) {
  return Boolean(pausedUntil && Date.parse(pausedUntil) > Date.now());
}

export function AdminPanel({ open, onClose, initialTab }: { open: boolean; onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab ?? "reports");
  useEffect(() => {
    if (open && initialTab) setTab(initialTab);
  }, [open, initialTab]);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [reportState, setReportState] = useState<"open" | "closed">("open");
  const [queue, setQueue] = useState<AdminListing[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [q, setQ] = useState("");
  const [submittedQ, setSubmittedQ] = useState("");
  const [products, setProducts] = useState<AdminListingFull[]>([]);
  const [productPage, setProductPage] = useState(1);
  const [productTotal, setProductTotal] = useState(0);
  const [queueSelected, setQueueSelected] = useState<Set<string>>(() => new Set());
  const [contactMessages, setContactMessages] = useState<AdminContactMessage[]>([]);
  const [contactState, setContactState] = useState<ContactStatus>("new");
  const [contactReplyConversations, setContactReplyConversations] = useState<Record<string, string>>({});
  const [escalatedDisputes, setEscalatedDisputes] = useState<AdminEscalatedDispute[]>([]);
  const [disputeDrafts, setDisputeDrafts] = useState<Record<string, string>>({});
  const [replyingToDispute, setReplyingToDispute] = useState<string | null>(null);
  const [messageUserTarget, setMessageUserTarget] = useState<AdminUser | null>(null);
  const [messageDraft, setMessageDraft] = useState("");
  const [messageSending, setMessageSending] = useState(false);
  const [pq, setPq] = useState("");
  const [queueQ, setQueueQ] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [dac7Rows, setDac7Rows] = useState<Dac7SellerRow[]>([]);
  const [dpq, setDpq] = useState("");
  const [loadedOnce, setLoadedOnce] = useState(false);
  const filteredQueue = queue.filter((listing) => {
    const needle = queueQ.trim().toLowerCase();
    if (!needle) return true;
    return (
      listing.title.toLowerCase().includes(needle) ||
      (listing.seller_handle ?? "").toLowerCase().includes(needle) ||
      (listing.seller_name ?? "").toLowerCase().includes(needle)
    );
  });
  const productTotalPages = Math.max(1, Math.ceil(productTotal / PRODUCT_PAGE_SIZE));
  const allVisibleQueueSelected =
    filteredQueue.length > 0 && filteredQueue.every((listing) => queueSelected.has(listing.id));
  const contactCounts: Record<ContactStatus, number> = { new: 0, chat: 0, closed: 0 };
  for (const message of contactMessages) contactCounts[message.status] += 1;
  const visibleContactMessages = contactMessages.filter((message) => message.status === contactState);
  useEffect(() => { const t = setTimeout(() => setDpq(pq), 350); return () => clearTimeout(t); }, [pq]);
  useEffect(() => { const t = setTimeout(() => setSubmittedQ(q), 350); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    if (productPage > productTotalPages) setProductPage(productTotalPages);
  }, [productPage, productTotalPages]);
  useEffect(() => {
    const el = tabBarRef.current;
    if (!open || !el) return;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      if (el.scrollWidth <= el.clientWidth) return;
      event.preventDefault();
      el.scrollLeft += event.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [open]);
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 24, y: 80 });
  const [size, setSize] = useState<{ w: number; h: number | null }>({ w: 512, h: null });
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const resize = useRef<{ startX: number; startY: number; startW: number; startH: number } | null>(null);
  const tabBarRef = useRef<HTMLDivElement | null>(null);
  const tabDrag = useRef<{ startX: number; scrollLeft: number; moved: boolean } | null>(null);
  const tabDragMoved = useRef(false);

  function scrollTabs(direction: -1 | 1) {
    const el = tabBarRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(180, el.clientWidth * 0.6), behavior: "smooth" });
  }

  function panelWidth() {
    return Math.min(size.w, window.innerWidth * 0.94);
  }
  function panelHeight() {
    if (size.h === null) return Math.min(window.innerHeight * 0.88, 720);
    return Math.min(size.h, window.innerHeight * 0.94);
  }

  const getReports = useServerFn(listReports);
  const getQueue = useServerFn(listModerationQueue);
  const findUsers = useServerFn(searchUsers);
  const doResolve = useServerFn(resolveReport);
  const doModerate = useServerFn(moderateListing);
  const doBan = useServerFn(banUser);
  const doPro = useServerFn(setUserPro);
  const doPause = useServerFn(pauseUser);
  const doClearPause = useServerFn(clearUserPause);
  const doWarnUser = useServerFn(warnUser);
  const doWarnListing = useServerFn(warnListing);
  const getAll = useServerFn(listAllListings);
  const doBulkModerate = useServerFn(bulkModerateListings);
  const doPauseListing = useServerFn(pauseListing);
  const getContactMessages = useServerFn(listContactMessages);
  const getEscalatedDisputes = useServerFn(listEscalatedDisputes);
  const sendDisputeReply = useServerFn(replyToOrderDispute);
  const markContactHandled = useServerFn(markContactMessageHandled);
  const prepareReply = useServerFn(prepareContactReply);
  const doDeleteListing = useServerFn(deleteListingAdmin);
  const runReportAi = useServerFn(runReportAiTriage);
  const runDisputeAi = useServerFn(runDisputeAiTriage);
  const messageUser = useServerFn(sendAdminMessage);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(POS_KEY);
      if (raw) setPos(JSON.parse(raw));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      const rawSize = localStorage.getItem(SIZE_KEY);
      if (rawSize) {
        const parsed = JSON.parse(rawSize) as { w?: number; h?: number | null };
        if (typeof parsed.w === "number") setSize({ w: parsed.w, h: typeof parsed.h === "number" ? parsed.h : null });
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    function keepPanelInViewport() {
      const width = Math.min(Math.min(size.w, window.innerWidth * 0.94), window.innerWidth * 0.94);
      const height = size.h === null ? Math.min(window.innerHeight * 0.88, 720) : Math.min(size.h, window.innerHeight * 0.94);
      setPos((current) => ({
        x: Math.max(8, Math.min(current.x, window.innerWidth - width - 8)),
        y: Math.max(8, Math.min(current.y, window.innerHeight - height - 8)),
      }));
    }
    keepPanelInViewport();
    window.addEventListener("resize", keepPanelInViewport);
    return () => window.removeEventListener("resize", keepPanelInViewport);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, size.w, size.h]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === "reports") setReports(await getReports({ data: { state: reportState } }));
      else if (tab === "queue") {
        const rows = await getQueue();
        setQueue(rows);
        setQueueSelected((current) => new Set([...current].filter((id) => rows.some((row) => row.id === id))));
      }
      else if (tab === "products") {
        const result = await getAll({ data: { q: dpq, categories, page: productPage, pageSize: PRODUCT_PAGE_SIZE } });
        setProducts(result.items);
        setProductTotal(result.total);
      }
      else if (tab === "users") setUsers(await findUsers({ data: { q: submittedQ } }));
      else if (tab === "contact") setContactMessages(await getContactMessages());
      else if (tab === "disputes") setEscalatedDisputes(await getEscalatedDisputes());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Laden fehlgeschlagen");
    } finally {
      setLoading(false);
      setLoadedOnce(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, dpq, categories, submittedQ, reportState, productPage]);

  async function openContactReply(message: AdminContactMessage) {
    try {
      const { conversationId } = await prepareReply({ data: { contactMessageId: message.id } });
      setContactReplyConversations((current) => ({ ...current, [message.id]: conversationId }));
      setContactMessages((current) =>
        current.map((item) =>
          item.id === message.id
            ? { ...item, conversation_id: conversationId, status: item.handled ? "closed" : "chat" }
            : item,
        ),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Antwort-Chat konnte nicht geöffnet werden.");
    }
  }

  async function replyToDispute(dispute: AdminEscalatedDispute) {
    const body = disputeDrafts[dispute.id]?.trim();
    if (!body || replyingToDispute) return;
    setReplyingToDispute(dispute.id);
    try {
      await sendDisputeReply({ data: { disputeId: dispute.id, body } });
      setDisputeDrafts((current) => ({ ...current, [dispute.id]: "" }));
      setEscalatedDisputes(await getEscalatedDisputes());
      toast.success("Antwort wurde im Bestell-Chat gesendet.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Antwort konnte nicht gesendet werden.");
    } finally {
      setReplyingToDispute(null);
    }
  }

  async function sendUserMessage(event: React.FormEvent) {
    event.preventDefault();
    const target = messageUserTarget;
    const body = messageDraft.trim();
    if (!target || !body || messageSending) return;
    setMessageSending(true);
    try {
      await messageUser({ data: { userId: target.id, body } });
      toast.success("Nachricht gesendet.");
      setMessageUserTarget(null);
      setMessageDraft("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nachricht konnte nicht gesendet werden.");
    } finally {
      setMessageSending(false);
    }
  }

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetchDac7Report()
      .then((rows) => {
        if (active) setDac7Rows(rows);
      })
      .catch(() => {
        if (active) setDac7Rows([]);
      });
    return () => {
      active = false;
    };
  }, [open]);

  function startDrag(clientX: number, clientY: number) {
    drag.current = { dx: clientX - pos.x, dy: clientY - pos.y };
  }
  function moveDrag(clientX: number, clientY: number) {
    if (!drag.current) return;
    const width = panelWidth();
    const next = {
      x: Math.max(8, Math.min(clientX - drag.current.dx, window.innerWidth - width - 8)),
      y: Math.max(8, Math.min(clientY - drag.current.dy, window.innerHeight - panelHeight() - 8)),
    };
    setPos(next);
  }
  function endDrag() {
    if (!drag.current) return;
    drag.current = null;
    try {
      localStorage.setItem(POS_KEY, JSON.stringify(pos));
    } catch {
      /* ignore */
    }
  }

  function startResize(clientX: number, clientY: number) {
    resize.current = { startX: clientX, startY: clientY, startW: panelWidth(), startH: panelHeight() };
  }
  function moveResize(clientX: number, clientY: number) {
    if (!resize.current) return;
    const r = resize.current;
    const nextW = Math.max(320, Math.min(r.startW + (clientX - r.startX), window.innerWidth - 16));
    const nextH = Math.max(360, Math.min(r.startH + (clientY - r.startY), window.innerHeight - 16));
    setSize({ w: nextW, h: nextH });
  }
  function endResize() {
    if (!resize.current) return;
    resize.current = null;
    try {
      localStorage.setItem(SIZE_KEY, JSON.stringify(size));
    } catch {
      /* ignore */
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed z-[90] flex max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-2xl"
      style={{ left: pos.x, top: pos.y, width: panelWidth(), height: panelHeight() }}
      onMouseMove={(e) => {
        moveDrag(e.clientX, e.clientY);
        moveResize(e.clientX, e.clientY);
      }}
      onMouseUp={() => {
        endDrag();
        endResize();
      }}
      onMouseLeave={() => {
        endDrag();
        endResize();
      }}
      onTouchMove={(e) => {
        moveDrag(e.touches[0].clientX, e.touches[0].clientY);
        moveResize(e.touches[0].clientX, e.touches[0].clientY);
      }}
      onTouchEnd={() => {
        endDrag();
        endResize();
      }}
    >
      <header
        className="flex cursor-grab items-center gap-2 border-b border-border bg-brand-soft/50 px-4 py-3 active:cursor-grabbing"
        onMouseDown={(e) => startDrag(e.clientX, e.clientY)}
        onTouchStart={(e) => startDrag(e.touches[0].clientX, e.touches[0].clientY)}
      >
        <GripHorizontal className="h-4 w-4 text-muted-foreground" />
        <h2 className="flex-1 font-display text-lg font-black text-brand-ink">Admin-Panel</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Schließen"
          className="grid h-10 w-10 place-items-center rounded-full hover:bg-card"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="flex items-center gap-1 border-b border-border px-2 py-2">
        <button
          type="button"
          onClick={() => scrollTabs(-1)}
          aria-label="Tabs nach links"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-brand-soft hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      <div
        ref={tabBarRef}
        className="flex min-w-0 flex-1 cursor-grab select-none gap-1.5 overflow-x-auto px-0.5 [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-track]:bg-transparent active:cursor-grabbing"
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          tabDrag.current = { startX: e.clientX, scrollLeft: e.currentTarget.scrollLeft, moved: false };
          tabDragMoved.current = false;
        }}
        onMouseMove={(e) => {
          const d = tabDrag.current;
          if (!d) return;
          const dx = e.clientX - d.startX;
          if (Math.abs(dx) > 4) d.moved = true;
          e.currentTarget.scrollLeft = d.scrollLeft - dx;
        }}
        onMouseUp={() => {
          if (tabDrag.current) {
            tabDragMoved.current = tabDrag.current.moved;
            tabDrag.current = null;
          }
        }}
        onMouseLeave={() => {
          if (tabDrag.current) {
            tabDragMoved.current = tabDrag.current.moved;
            tabDrag.current = null;
          }
        }}
        onClickCapture={(e) => {
          if (tabDragMoved.current) {
            e.preventDefault();
            e.stopPropagation();
            tabDragMoved.current = false;
          }
        }}
      >
        {([
          ["reports", "Meldungen", <Flag key="a" className="h-4 w-4" />],
          ["queue", "Moderation", <ShieldCheck key="b" className="h-4 w-4" />],
          ["products", "Produkte", <Package key="d" className="h-4 w-4" />],
          ["users", "Nutzer", <Users key="c" className="h-4 w-4" />],
          ["codes", "Codes", <TicketCheck key="t" className="h-4 w-4" />],
          ["ai", "KI-Konsole", <Bot key="i" className="h-4 w-4" />],
          ["news", "Schaufenster", <LayoutList key="n" className="h-4 w-4" />],
          ["contact", "Kontakt", <MessageSquare key="m" className="h-4 w-4" />],
          ["post", "Post", <Mail key="p" className="h-4 w-4" />],
          ["disputes", "Bestellfälle", <ShoppingBag key="o" className="h-4 w-4" />],
          ["tax", "Steuern", <Percent key="s" className="h-4 w-4" />],
          ["launch", "Launch-Hinweis", <Rocket key="l" className="h-4 w-4" />],
          ["dac7", `Finanzamt (DAC7) (${dac7Rows.length})`, <Landmark key="f" className="h-4 w-4" />],
        ] as [Tab, string, React.ReactNode][])
          .filter(([key]) => key !== "dac7" || dac7Rows.length > 0)
          .map(([key, label, icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            aria-pressed={tab === key}
            className={`flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-bold transition ${
              tab === key
                ? "border-brand bg-brand text-primary-foreground shadow-sm"
                : "border-border bg-card/40 text-muted-foreground hover:border-brand/50 hover:text-foreground"
            }`}
          >
            {icon} {label}
          </button>
        ))}
      </div>
        <button
          type="button"
          onClick={() => scrollTabs(1)}
          aria-label="Tabs nach rechts"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-brand-soft hover:text-foreground"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {loading && !loadedOnce ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-brand-soft/50" />
            ))}
          </div>
        ) : tab === "dac7" ? (
          <Dac7Tab rows={dac7Rows} />
        ) : tab === "tax" ? (
          <TaxSettingsTab />
        ) : tab === "launch" ? (
          <PlatformLaunchSettings />
        ) : tab === "contact" ? (
          <>
            <div className="mb-3 flex flex-wrap gap-2">
              {([
                ["new", "Neu"],
                ["chat", "Bereits Chats"],
                ["closed", "Abgeschlossen"],
              ] as [ContactStatus, string][]).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setContactState(value)}
                  aria-pressed={contactState === value}
                  className={`min-h-10 rounded-full px-4 text-xs font-bold ${
                    contactState === value ? "bg-brand text-primary-foreground" : "border border-border text-muted-foreground"
                  }`}
                >
                  {label} ({contactCounts[value]})
                </button>
              ))}
            </div>
          {visibleContactMessages.length === 0 ? (
            <Empty
              text={
                contactState === "new"
                  ? "Keine neuen Kontakt-Nachrichten."
                  : contactState === "chat"
                    ? "Keine laufenden Kontakt-Chats."
                    : "Noch keine abgeschlossenen Kontakt-Nachrichten."
              }
            />
          ) : (
            <ul className="space-y-2">
              {visibleContactMessages.map((message) => (
                <li key={message.id} className={`rounded-2xl border p-3 ${message.priority === "high" && !message.handled ? "border-red-300 bg-red-50/50" : "border-border"}`}>
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-brand-ink">{message.name}</p>
                      <a href={`mailto:${message.email}`} className="break-all text-xs text-brand hover:underline">{message.email}</a>
                    </div>
                    <span className="flex shrink-0 flex-wrap justify-end gap-1">
                      {message.priority === "high" && (
                        <span className="rounded-full bg-red-600 px-2 py-1 text-xs font-bold text-white">Wichtig</span>
                      )}
                      <span className={`rounded-full px-2 py-1 text-xs font-bold ${message.handled ? "bg-muted text-muted-foreground" : "bg-amber-500/10 text-amber-700"}`}>
                        {message.handled ? "Erledigt" : "Offen"}
                      </span>
                    </span>
                  </div>
                  {message.topic && (
                    <p className="mt-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                      Anliegen: {message.topic === "anfrage" ? "Tarif / Extras" : message.topic === "bug" ? "Bug" : message.topic === "kooperation" ? "Kooperation" : "Allgemeine Frage"}
                    </p>
                  )}
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-5 text-foreground">{message.message}</p>
                  {message.sender_id ? (
                    contactReplyConversations[message.id] ? (
                    <Link
                      to="/nachrichten"
                      search={{ c: contactReplyConversations[message.id], offer: undefined }}
                      className="mt-3 inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-xs font-bold text-primary-foreground hover:opacity-90"
                    >
                      Antwort im Chat schreiben
                    </Link>
                    ) : (
                      <Action label="Im Chat antworten" onClick={() => openContactReply(message)} />
                    )
                  ) : (
                    <p className="mt-3 text-xs text-muted-foreground">
                      Gastnachricht – antworte per E-Mail.
                    </p>
                  )}
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <time className="text-xs text-muted-foreground" dateTime={message.created_at}>
                      {new Date(message.created_at).toLocaleString("de-DE")}
                    </time>
                    {!message.handled && (
                      <Action
                        label="Als erledigt markieren"
                        onClick={async () => {
                          try {
                            await markContactHandled({ data: { id: message.id } });
                            setContactMessages((current) => current.map((item) => item.id === message.id ? { ...item, handled: true, status: "closed" } : item));
                            toast.success("Nachricht als erledigt markiert.");
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "Nachricht konnte nicht aktualisiert werden.");
                          }
                        }}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          </>
        ) : tab === "disputes" ? (
          escalatedDisputes.length === 0 ? (
            <Empty text="Keine eskalierten Bestellfälle." />
          ) : (
            <ul className="space-y-3">
              {escalatedDisputes.map((dispute) => (
                <li key={dispute.id} className="rounded-2xl border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-brand-ink">
                        Bestellung #{dispute.order_id.slice(0, 8)} · {dispute.buyer_name} / {dispute.seller_name}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted-foreground">{dispute.reason}</p>
                      {dispute.resolution_note && (
                        <p className="mt-1 rounded-xl bg-amber-500/10 px-2 py-1 text-xs font-semibold text-amber-800">{dispute.resolution_note}</p>
                      )}
                    </div>
                    <time className="shrink-0 text-xs text-muted-foreground">
                      {new Date(dispute.created_at).toLocaleDateString("de-DE")}
                    </time>
                  </div>
                  <ol className="mt-3 max-h-56 space-y-2 overflow-y-auto rounded-xl bg-surface p-3">
                    {dispute.messages.map((message) => (
                      <li key={message.id} className="rounded-lg bg-card p-2">
                        <div className="flex justify-between gap-2 text-xs font-bold text-muted-foreground">
                          <span>{message.sender_name}</span>
                          <time>{new Date(message.created_at).toLocaleString("de-DE")}</time>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap break-words text-xs text-foreground">{message.body}</p>
                      </li>
                    ))}
                  </ol>
                  <form
                    className="mt-3 space-y-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void replyToDispute(dispute);
                    }}
                  >
                    <textarea
                      value={disputeDrafts[dispute.id] ?? ""}
                      onChange={(event) => setDisputeDrafts((current) => ({ ...current, [dispute.id]: event.target.value }))}
                      maxLength={4000}
                      rows={3}
                      placeholder="Antwort an Käufer und Verkäufer"
                      className="w-full rounded-xl border border-border bg-background p-3 text-sm"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={replyingToDispute === dispute.id || !disputeDrafts[dispute.id]?.trim()}
                        className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand px-4 text-xs font-bold text-primary-foreground disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {replyingToDispute === dispute.id ? "Sende …" : "Im Chat antworten"}
                      </button>
                      <Action
                        variant="ghost"
                        label={<><Bot className="h-3.5 w-3.5" /> KI prüfen</>}
                        onClick={async () => {
                          const result = await runDisputeAi({ data: { disputeId: dispute.id } });
                          toast.success(result.handled ? "KI hat den Fall entschieden und im Chat geantwortet." : result.note ?? "Manuelle Prüfung nötig.");
                          setEscalatedDisputes(await getEscalatedDisputes());
                        }}
                      />
                    </div>
                  </form>
                </li>
              ))}
            </ul>
          )
        ) : tab === "codes" ? (
          <CodesTab />
        ) : tab === "news" ? (
          <ShowcaseTab />
        ) : tab === "post" ? (
          <BroadcastTab />
        ) : tab === "ai" ? (
          <>
            <AiAutopilotSettings />
            <AiConsoleTab />
          </>
        ) : tab === "reports" ? (
          <>
          <div className="mb-3 flex gap-2">
            {([["open", "Offene Meldungen"], ["closed", "Erledigte Meldungen"]] as const).map(([state, label]) => (
              <button
                key={state}
                type="button"
                onClick={() => setReportState(state)}
                className={`min-h-10 rounded-full px-4 text-xs font-bold ${reportState === state ? "bg-brand text-primary-foreground" : "border border-border text-muted-foreground"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {reports.length === 0 ? (
            <Empty text="Keine Meldungen – alles ruhig." />
          ) : (
            <ul className="space-y-2">
              {reports.map((r) => (
                <li key={r.id} className="rounded-2xl border border-border p-3">
                  <div className="text-sm font-bold text-brand-ink">
                    {reportReasonLabel(r.reason)} · <span className="text-muted-foreground">{r.target_type}</span>
                  </div>
                  {r.note && <p className="mt-1 text-xs text-muted-foreground">{r.note}</p>}
                  {r.evidence_url && /^https?:\/\//i.test(r.evidence_url) && <a href={r.evidence_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold text-brand underline">Nachweis / Original-Link ansehen</a>}
                  {r.admin_note && <p className="mt-1 rounded-xl bg-brand-soft/60 px-2 py-1 text-xs text-brand-ink">{r.admin_note}</p>}
                  {r.status === "open" && (
                    <p className="mt-1 text-xs text-muted-foreground">Status: {r.status}{r.ai_handled ? " · von KI erledigt" : ""}</p>
                  )}
                  {r.status === "open" && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {r.target_type === "listing" && (
                      <>
                        <a
                          href={`/listing/${encodeURIComponent(r.target_id)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-bold text-brand-ink hover:border-brand hover:text-brand"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Produkt ansehen
                        </a>
                        <Action
                          variant="danger"
                          label={
                            <>
                              <LockKeyhole className="h-3.5 w-3.5" /> Produkt sperren
                            </>
                          }
                          onClick={async () => {
                            await doModerate({ data: { id: r.target_id, moderation_status: "rejected" } });
                            await doResolve({ data: { id: r.id, status: "resolved", adminNote: "Produkt aufgrund der Meldung gesperrt." } });
                            toast.success("Produkt gesperrt und Meldung erledigt.");
                            void load();
                          }}
                        />
                      </>
                    )}
                    {r.target_type === "shop" && (
                      <>
                        <a
                          href={`/shop/${encodeURIComponent(r.target_handle ?? r.target_id)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-bold text-brand-ink hover:border-brand hover:text-brand"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Shop ansehen
                        </a>
                        <Action
                          variant="danger"
                          label={
                            <>
                              <LockKeyhole className="h-3.5 w-3.5" /> Nutzer sperren
                            </>
                          }
                          onClick={async () => {
                            await doBan({ data: { userId: r.target_id, ban: true } });
                            await doResolve({ data: { id: r.id, status: "resolved", adminNote: "Nutzer aufgrund der Meldung dauerhaft gesperrt." } });
                            toast.success("Nutzer gesperrt und Meldung erledigt.");
                            void load();
                          }}
                        />
                      </>
                    )}
                    {r.target_type === "chat" && (
                      <a
                        href={`/nachrichten?c=${encodeURIComponent(r.target_id)}`}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-bold text-brand-ink hover:border-brand hover:text-brand"
                      >
                        <MessageSquare className="h-3.5 w-3.5" /> Chat öffnen
                      </a>
                    )}
                  </div>
                  )}
                  {r.status === "open" && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Action
                        variant="ghost"
                        label={<><Bot className="h-3.5 w-3.5" /> KI prüfen</>}
                        onClick={async () => {
                          const result = await runReportAi({ data: { reportId: r.id } });
                          toast.success(result.handled ? "KI hat die Meldung erledigt." : result.note ?? "Manuelle Prüfung nötig.");
                          void load();
                        }}
                      />
                      {r.target_user_id && (
                        <details className="relative">
                          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-4 text-xs font-bold text-amber-900 hover:bg-amber-100">
                            <Clock3 className="h-3.5 w-3.5" /> Pausieren
                          </summary>
                          <div className="absolute left-0 top-full z-10 mt-1 flex min-w-52 flex-col gap-1 rounded-2xl border border-border bg-card p-2 shadow-xl">
                            {([
                              [1, "1 Stunde pausieren"],
                              [24, "24 Stunden (1 Tag) pausieren"],
                              [168, "7 Tage pausieren"],
                            ] as const).map(([hours, label]) => (
                              <button
                                key={hours}
                                type="button"
                                className="rounded-xl px-3 py-2 text-left text-xs font-semibold text-brand-ink hover:bg-brand-soft"
                                onClick={async (event) => {
                                  await doPause({ data: { userId: r.target_user_id!, hours } });
                                  await doResolve({ data: { id: r.id, status: "resolved", adminNote: `Nutzer für ${hours} Stunde${hours === 1 ? "" : "n"} pausiert.` } });
                                  toast.success("Nutzer pausiert und Meldung erledigt.");
                                  void load();
                                  event.currentTarget.closest("details")?.removeAttribute("open");
                                }}
                              >
                                {label}
                              </button>
                            ))}
                            <button
                              type="button"
                              className="rounded-xl px-3 py-2 text-left text-xs font-bold text-red-700 hover:bg-red-50"
                              onClick={async () => {
                                await doBan({ data: { userId: r.target_user_id!, ban: true } });
                                await doResolve({ data: { id: r.id, status: "resolved", adminNote: "Nutzer dauerhaft aufgrund der Meldung gesperrt." } });
                                toast.success("Nutzer dauerhaft gesperrt und Meldung erledigt.");
                                void load();
                              }}
                            >
                              Dauerhaft sperren
                            </button>
                          </div>
                        </details>
                      )}
                      <Action
                        variant="ghost"
                        label="Unschuldig (Abweisen)"
                        onClick={async () => {
                          await doResolve({ data: { id: r.id, status: "dismissed" } });
                          toast.success("Meldung als unbegründet geschlossen.");
                          void load();
                        }}
                      />
                    </div>
                  )}
                  {r.status !== "open" && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-700">
                        <Check className="h-3 w-3" /> Erledigt von Admin
                      </span>
                      {r.resolved_at && (
                        <time dateTime={r.resolved_at} className="text-xs text-muted-foreground">
                          {new Date(r.resolved_at).toLocaleString("de-DE")}
                        </time>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )
          }
          </>
        ) : tab === "queue" ? (
          <div className="space-y-2.5">
            <input
              value={queueQ}
              onChange={(e) => setQueueQ(e.target.value)}
              placeholder="Listing oder Creator suchen …"
              aria-label="Listing oder Creator suchen"
              className="min-h-11 w-full rounded-full border border-border bg-background px-4 text-sm focus:border-brand focus:outline-none"
            />
            {filteredQueue.length > 0 && (
              <div className="flex justify-end">
                <Action
                  label="Alle freigeben"
                  onClick={async () => {
                    const result = await doBulkModerate({ data: { ids: filteredQueue.map((l) => l.id) } });
                    toast.success(`${result.updated} Produkte freigegeben.`);
                    await load();
                  }}
                />
              </div>
            )}
            {filteredQueue.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-2">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-brand-ink">
                  <input
                    type="checkbox"
                    checked={allVisibleQueueSelected}
                    onChange={(event) => {
                      if (event.target.checked) {
                        setQueueSelected((current) => new Set([...current, ...filteredQueue.map((listing) => listing.id)]));
                      } else {
                        setQueueSelected((current) => {
                          const next = new Set(current);
                          for (const listing of filteredQueue) next.delete(listing.id);
                          return next;
                        });
                      }
                    }}
                    className="h-4 w-4 accent-[var(--brand,#7c3aed)]"
                  />
                  Alle sichtbaren auswählen
                </label>
                {queueSelected.size > 0 && (
                  <>
                    <span className="text-xs text-muted-foreground">{queueSelected.size} ausgewählt</span>
                    <div className="ml-auto flex flex-wrap gap-2">
                      <Action
                        label="Freigeben"
                        onClick={async () => {
                          const result = await doBulkModerate({ data: { ids: [...queueSelected] } });
                          toast.success(`${result.updated} Produkte freigegeben.`);
                          await load();
                        }}
                      />
                      <Action
                        variant="ghost"
                        label="Auswahl aufheben"
                        onClick={async () => { setQueueSelected(new Set()); }}
                      />
                    </div>
                  </>
                )}
              </div>
            )}
            {queue.length === 0 ? (
              <Empty text="Keine Produkte in der Warteschlange." />
            ) : filteredQueue.length === 0 ? (
              <Empty text="Keine Produkte passen zu deiner Suche." />
            ) : (
            <ul className="space-y-2">
              {filteredQueue.map((l) => (
                <li key={l.id} className="rounded-2xl border border-border p-3">
                  <div className="flex items-center gap-3">
                    <label className="flex shrink-0 items-center">
                      <input
                        type="checkbox"
                        checked={queueSelected.has(l.id)}
                        onChange={(event) => {
                          setQueueSelected((current) => {
                            const next = new Set(current);
                            if (event.target.checked) next.add(l.id);
                            else next.delete(l.id);
                            return next;
                          });
                        }}
                        aria-label={`${l.title} auswählen`}
                        className="h-4 w-4 accent-[var(--brand,#7c3aed)]"
                      />
                    </label>
                    <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-brand-soft">
                      {l.cover_url ? <img src={l.cover_url} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <Package className="h-5 w-5 text-brand" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-brand-ink">{l.title}</p>
                      <p className="truncate text-xs text-muted-foreground">{l.seller_handle ? `@${l.seller_handle}` : (l.seller_name || "Creator")} · {pauseIsActive(l.paused_until) ? "pausiert" : l.status === "published" ? "online" : "pausiert"}</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {l.moderation_status === "rejected" && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-black text-red-700">Gesperrt</span>}
                        {pauseIsActive(l.paused_until) && (
                          <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-black text-orange-800">Vom Admin pausiert</span>
                        )}
                        {l.status === "draft" && (
                          <span className={`rounded-full px-2 py-0.5 text-xs font-black ${l.moderation_note === "seller_paused" ? "bg-amber-100 text-amber-800" : "bg-orange-100 text-orange-800"}`}>
                            {l.moderation_note === "seller_paused" ? "Vom Verkäufer pausiert" : l.moderation_note === "admin_paused" ? "Vom Admin pausiert" : "Pausiert"}
                          </span>
                        )}
                        {l.moderation_status === "pending" && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-black text-blue-700">Offene Prüfung</span>}
                        {l.moderation_note?.startsWith("KI") && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-black text-violet-700">KI</span>}
                      </div>
                      {l.moderation_note && <p className="mt-1 truncate text-xs text-muted-foreground">{l.moderation_note}</p>}
                      <p className="mt-0.5 text-xs font-semibold text-muted-foreground">{formatModerationTime(l.moderation_at)}</p>
                      {pauseIsActive(l.paused_until) && (
                        <p className="mt-0.5 text-xs font-semibold text-amber-700">
                          Pausiert bis {new Date(l.paused_until!).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <Action
                      label="Freigeben"
                      onClick={async () => {
                        await doModerate({ data: { id: l.id, moderation_status: "approved" } });
                        toast.success("Freigegeben und veröffentlicht");
                        void load();
                      }}
                    />
                    <Action
                      variant="ghost"
                      label="Löschen"
                      onClick={async () => {
                        if (!confirm("Listing löschen oder archivieren?")) return;
                        const result = await doDeleteListing({ data: { id: l.id } });
                        toast.success(result.archived ? "Archiviert – Kaufbelege bleiben erhalten." : "Gelöscht.");
                        void load();
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
            )}
          </div>
        ) : tab === "products" ? (
          <div className="space-y-3">
            <p className="rounded-xl bg-brand-soft/50 px-3 py-2 text-xs text-muted-foreground">
              Hier kannst du Produkte pausieren oder sperren. Pausierte und gesperrte Produkte erscheinen danach im Tab „Moderation“. Dort kannst du sie entsperren oder löschen.
            </p>
            <form onSubmit={(e) => { e.preventDefault(); void load(); }} className="flex gap-2">
              <input value={pq} onChange={(e) => { setPq(e.target.value); setProductPage(1); }} placeholder="Produkt oder Kategorie suchen …" className="min-h-11 flex-1 rounded-full border border-border bg-background px-4 text-sm focus:border-brand focus:outline-none" />
              <button type="submit" className="min-h-11 rounded-full bg-brand px-4 text-sm font-bold text-primary-foreground">Suchen</button>
            </form>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Kategorien (mehrere möglich)</span>
                {categories.length > 0 && (
                  <button
                    type="button"
                    onClick={() => { setCategories([]); setProductPage(1); }}
                    className="inline-flex min-h-8 items-center gap-1 rounded-full border border-border px-2 text-xs font-bold text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3 w-3" /> Auswahl löschen
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PRODUCT_CATEGORIES.map((category) => {
                  const selected = categories.includes(category.slug);
                  return (
                    <button
                      key={category.slug}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => { setCategories((current) => selected ? current.filter((item) => item !== category.slug) : [...current, category.slug]); setProductPage(1); }}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition ${
                        selected
                          ? "border-brand bg-brand text-primary-foreground shadow-sm"
                          : "border-border bg-card text-muted-foreground hover:border-brand/50 hover:text-foreground"
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" />}
                      {category.label}
                    </button>
                  );
                })}
              </div>
            </div>
            {products.length === 0 ? <Empty text="Keine Produkte gefunden." /> : (
              <ul className="space-y-2">
                {products.map((l) => (
                  <li key={l.id} className="rounded-2xl border border-border p-3">
                    <div className="flex items-center gap-3">
                      <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand-soft">
                        {l.cover_url ? <img src={l.cover_url} alt="" className="h-full w-full object-cover" /> : <Package className="h-5 w-5 text-brand" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <a href={`/listing/${l.id}`} target="_blank" rel="noreferrer" className="block truncate text-sm font-bold text-brand-ink hover:text-brand">{l.title}</a>
                        <p className="text-xs text-muted-foreground">{l.seller_handle ? `@${l.seller_handle}` : (l.seller_name || "Creator")} · {(l.price_cents / 100).toFixed(2)} {l.currency?.toUpperCase()} · {l.category ?? "ohne Kategorie"}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {l.status === "published" && l.moderation_status === "approved" && !pauseIsActive(l.paused_until) && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-black text-emerald-700">Online</span>}
                          {l.moderation_status === "pending" && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-black text-blue-700">Offene Prüfung</span>}
                          {l.moderation_status === "rejected" && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-black text-red-700">Gesperrt</span>}
                          {pauseIsActive(l.paused_until) && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-black text-orange-800">Vom Admin pausiert</span>}
                          {l.status !== "published" && (
                            <span className={`rounded-full px-2 py-0.5 text-xs font-black ${l.moderation_note === "seller_paused" ? "bg-amber-100 text-amber-800" : l.moderation_note === "admin_paused" ? "bg-orange-100 text-orange-800" : "bg-muted text-muted-foreground"}`}>
                              {l.moderation_note === "seller_paused" ? "Vom Verkäufer pausiert" : l.moderation_note === "admin_paused" ? "Vom Admin pausiert" : l.status === "archived" ? "Archiviert" : "Pausiert / Entwurf"}
                            </span>
                          )}
                          {l.moderation_note?.startsWith("KI") && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-black text-violet-700">KI</span>}
                        </div>
                        {l.moderation_note && <p className="mt-1 truncate text-xs text-muted-foreground">{l.moderation_note}</p>}
                        <p className="mt-0.5 text-xs font-semibold text-muted-foreground">{formatModerationTime(l.moderation_at)}</p>
                        {pauseIsActive(l.paused_until) && (
                          <p className="mt-0.5 text-xs font-semibold text-amber-700">
                            Pausiert bis {new Date(l.paused_until!).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {l.status === "published" && l.moderation_status === "approved" && !pauseIsActive(l.paused_until) && (
                        <PauseMenu
                          onPause={async (hours) => {
                            await doPauseListing({ data: { id: l.id, hours } });
                            toast.success("Pausiert");
                            void load();
                          }}
                        />
                      )}
                      {l.moderation_status !== "rejected" && (
                        <Action
                          variant="ghost"
                          label="Sperren"
                          onClick={async () => {
                            await doModerate({ data: { id: l.id, moderation_status: "rejected", moderation_note: "Im Admin-Panel gesperrt" } });
                            toast.success("Gesperrt");
                            void load();
                          }}
                        />
                      )}
                      <Action
                        variant="ghost"
                        label="Warnung"
                        onClick={async () => {
                          await doWarnListing({ data: { id: l.id } });
                          toast.success("Warnung gesendet");
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {productTotal > PRODUCT_PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs text-muted-foreground">
                  Seite {productPage} von {productTotalPages} · {productTotal} Produkte
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={productPage <= 1}
                    onClick={() => setProductPage((page) => Math.max(1, page - 1))}
                    className="min-h-10 rounded-full border border-border px-4 text-xs font-bold text-brand-ink disabled:opacity-40"
                  >
                    Zurück
                  </button>
                  <button
                    type="button"
                    disabled={productPage >= productTotalPages}
                    onClick={() => setProductPage((page) => Math.min(productTotalPages, page + 1))}
                    className="min-h-10 rounded-full border border-border px-4 text-xs font-bold text-brand-ink disabled:opacity-40"
                  >
                    Weiter
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSubmittedQ(q);
              }}
              className="flex gap-2"
            >
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Name oder Handle suchen …"
                className="min-h-11 flex-1 rounded-full border border-border bg-background px-4 text-sm focus:border-brand focus:outline-none"
              />
              <button type="submit" className="min-h-11 rounded-full bg-brand px-4 text-sm font-bold text-primary-foreground">
                Suchen
              </button>
            </form>
            {users.length === 0 ? (
              <Empty text="Keine Nutzer:innen gefunden." />
            ) : (
              <ul className="space-y-2">
                {users.map((u) => (
                  <li key={u.id} className="rounded-2xl border border-border p-3">
                    <div className="flex items-start gap-3">
                      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-black text-brand-ink">
                        {(u.display_name ?? u.handle ?? "?").slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-brand-ink">
                          {u.display_name ?? "Ohne Namen"}
                          {u.is_pro && <span className="rounded-full bg-gold px-2 py-0.5 text-xs font-black text-gold-foreground shadow-sm">PRO</span>}
                          {u.is_verified && <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand"><BadgeCheck className="h-3 w-3" /> Verifiziert</span>}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          @{u.handle ?? "—"} · {u.roles.join(", ") || "buyer"}
                          {u.banned ? " · dauerhaft gesperrt" : u.suspended_until && new Date(u.suspended_until) > new Date() ? ` · pausiert bis ${new Date(u.suspended_until).toLocaleDateString("de-DE")}` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setMessageUserTarget(u);
                          setMessageDraft("");
                        }}
                        className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-bold text-brand-ink hover:border-brand hover:text-brand"
                      >
                        <MessageSquare className="h-3.5 w-3.5" /> Nachricht senden
                      </button>
                    </div>
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs font-bold text-brand">Aktionen anzeigen</summary>
                      <div className="mt-2 flex flex-wrap gap-2">
                      <Action
                        label={u.banned ? "Entsperren" : "Sperren"}
                        variant={u.banned ? "danger" : "ghost"}
                        onClick={async () => {
                          await doBan({ data: { userId: u.id, ban: !u.banned } });
                          toast.success("Gespeichert");
                          void load();
                        }}
                      />
                      {!u.banned && (
                        <PauseMenu
                          active={Boolean(u.suspended_until && new Date(u.suspended_until) > new Date())}
                          onPause={async (hours) => {
                            await doPause({ data: { userId: u.id, hours } });
                            toast.success("Pausiert");
                            void load();
                          }}
                          onResume={async () => {
                            await doClearPause({ data: { userId: u.id } });
                            toast.success("Pause beendet.");
                            void load();
                          }}
                        />
                      )}
                      <Action
                        label={u.is_pro ? "Pro entziehen" : "Pro vergeben"}
                        variant={u.is_pro ? "gold" : "ghost"}
                        onClick={async () => {
                          await doPro({ data: { userId: u.id, pro: !u.is_pro } });
                          toast.success(u.is_pro ? "Jetzt Standard" : "Jetzt Pro");
                          void load();
                        }}
                      />
                      <Action
                        variant="ghost"
                        label="Warnung"
                        onClick={async () => {
                          await doWarnUser({ data: { userId: u.id } });
                          toast.success("Warnung gesendet");
                        }}
                      />
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <Dialog
        open={Boolean(messageUserTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !messageSending) {
            setMessageUserTarget(null);
            setMessageDraft("");
          }
        }}
      >
        <DialogContent className="max-w-md rounded-3xl border-border bg-card p-6">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-black text-brand-ink">
              Nachricht an {messageUserTarget?.display_name ?? (messageUserTarget?.handle ? `@${messageUserTarget.handle}` : "Nutzer")}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={(event) => void sendUserMessage(event)} className="space-y-3">
            <textarea
              autoFocus
              value={messageDraft}
              onChange={(event) => setMessageDraft(event.target.value)}
              maxLength={4000}
              rows={4}
              placeholder="Nachricht schreiben …"
              className="w-full rounded-2xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">{messageDraft.length}/4000</span>
              <button
                type="submit"
                disabled={messageSending || !messageDraft.trim()}
                className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand px-4 text-sm font-bold text-primary-foreground disabled:opacity-50"
              >
                <Send className="h-4 w-4" /> {messageSending ? "Sende …" : "Senden"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <button
        type="button"
        aria-label="Panelgröße ändern"
        title="Ziehen zum Vergrößern/Verkleinern"
        className="absolute bottom-0 right-0 z-10 grid h-6 w-6 cursor-nwse-resize touch-none place-items-center text-muted-foreground hover:text-brand"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          startResize(e.clientX, e.clientY);
        }}
        onTouchStart={(e) => {
          e.stopPropagation();
          startResize(e.touches[0].clientX, e.touches[0].clientY);
        }}
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
          <path d="M14 6 6 14M14 10l-4 4" />
        </svg>
      </button>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="px-4 py-10 text-center text-sm text-muted-foreground">{text}</p>;
}

function CodesTab() {
  const getCodes = useServerFn(listRedeemCodes);
  const createCode = useServerFn(createRedeemCode);
  const removeCode = useServerFn(deleteRedeemCode);
  const [codes, setCodes] = useState<AdminRedeemCode[]>([]);
  const [code, setCode] = useState("");
  const [codeType, setCodeType] = useState<"founder" | "pro" | "discount">("pro");
  const [maxUses, setMaxUses] = useState("1");
  const [validDays, setValidDays] = useState("unlimited");
  const [durationDays, setDurationDays] = useState("30");
  const [discountPercent, setDiscountPercent] = useState("10");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setCodes(await getCodes());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Codes konnten nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }, [getCodes]);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const created = await createCode({
        data: {
          code,
          codeType,
          maxUses: maxUses === "unlimited" ? null : Number(maxUses),
          validDays: validDays === "unlimited" ? null : Number(validDays),
          durationDays: codeType === "pro" ? Number(durationDays) : null,
          discountPercent: codeType === "discount" ? Number(discountPercent) : null,
        },
      });
      setCode("");
      toast.success(`Code ${created.code} erstellt.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Code konnte nicht erstellt werden.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-3 rounded-2xl border border-border p-3">
        <h3 className="font-bold text-brand-ink">Einlöse-Code erstellen</h3>
        <label className="block text-xs font-semibold text-muted-foreground">
          Code-Name <span className="font-normal">(leer lassen für Zufallscode)</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            maxLength={40}
            pattern="[A-Z0-9-]{3,40}"
            placeholder="CREAHQ-ABC123"
            className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm text-brand-ink"
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-muted-foreground">
            Typ
            <select value={codeType} onChange={(event) => setCodeType(event.target.value as "founder" | "pro" | "discount")} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-brand-ink">
              <option value="founder">Founder</option>
              <option value="pro">Pro</option>
              <option value="discount">Rabattcode</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-muted-foreground">
            Maximale Einlösungen
            <select value={maxUses} onChange={(event) => setMaxUses(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-brand-ink">
              <option value="1">1 Einlösung</option>
              <option value="5">5 Einlösungen</option>
              <option value="10">10 Einlösungen</option>
              <option value="unlimited">Unbegrenzt</option>
            </select>
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-muted-foreground">
            Code gültig für
            <select value={validDays} onChange={(event) => setValidDays(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-brand-ink">
              <option value="unlimited">Unbegrenzt</option>
              <option value="7">7 Tage</option>
              <option value="30">30 Tage</option>
              <option value="90">90 Tage</option>
              <option value="365">1 Jahr</option>
            </select>
          </label>
          {codeType === "pro" ? (
            <label className="text-xs font-semibold text-muted-foreground">
              Pro-Zugang dauert
              <select value={durationDays} onChange={(event) => setDurationDays(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-brand-ink">
                <option value="7">7 Tage</option>
                <option value="30">30 Tage</option>
                <option value="90">90 Tage</option>
                <option value="365">1 Jahr</option>
              </select>
            </label>
          ) : codeType === "discount" ? (
            <label className="text-xs font-semibold text-muted-foreground">
              Rabatt
              <select value={discountPercent} onChange={(event) => setDiscountPercent(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-brand-ink">
                {[5, 10, 15, 20, 25, 50].map((percent) => <option key={percent} value={percent}>{percent} %</option>)}
              </select>
            </label>
          ) : null}
        </div>
        <button type="submit" disabled={saving} className="min-h-11 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground disabled:opacity-60">
          {saving ? "Wird erstellt …" : "Code erstellen"}
        </button>
      </form>

      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full min-w-[35rem] text-left text-xs">
          <thead className="bg-brand-soft/50 text-muted-foreground">
            <tr><th className="p-3">Code</th><th className="p-3">Typ</th><th className="p-3">Einlösungen</th><th className="p-3">Status</th><th className="p-3">Aktion</th></tr>
          </thead>
          <tbody>
            {codes.map((item) => {
              const exhausted = item.max_uses !== null && item.used_count >= item.max_uses;
              return (
                <tr key={item.id} className="border-t border-border">
                  <td className="p-3 font-mono font-bold text-brand-ink">{item.code}</td>
                  <td className="p-3">{item.code_type === "beta_tester" ? "Frühzugang" : item.code_type === "founder" ? "Founder" : item.code_type === "discount" ? `${item.discount_percent}% Rabatt` : `Pro · ${item.duration_days ?? "dauerhaft"} Tage`}</td>
                  <td className="p-3">{item.used_count} / {item.max_uses ?? "∞"}</td>
                  <td className="p-3"><span className={exhausted || (item.valid_until !== null && new Date(item.valid_until) <= new Date()) ? "font-bold text-muted-foreground" : "font-bold text-emerald-700"}>{exhausted ? "Eingelöst" : item.valid_until !== null && new Date(item.valid_until) <= new Date() ? "Abgelaufen" : "Aktiv"}</span></td>
                  <td className="p-3"><Action variant="ghost" label="Löschen" onClick={async () => { await removeCode({ data: { id: item.id, codeType: item.code_type } }); toast.success("Code gelöscht."); await load(); }} /></td>
                </tr>
              );
            })}
            {!loading && codes.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Noch keine Codes vorhanden.</td></tr>}
            {loading && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Codes werden geladen …</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AiConsoleTab() {
  const [command, setCommand] = useState("");
  const [logs, setLogs] = useState<string[]>([
    "KI-Konsole bereit.",
    "Der KI-Autopilot oben übernimmt neue Meldungen und eskalierte Bestellfälle, sobald Modus und API-Key gesetzt sind.",
    "Freie Konsolen-Befehle werden hier nicht ausgeführt.",
  ]);

  function run(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = command.trim();
    if (!trimmed) return;
    setLogs((current) => [
      ...current,
      `> ${trimmed}`,
      "Nicht verfügbar: Für diese Konsole ist noch keine KI- oder Datenintegration konfiguriert.",
    ]);
    setCommand("");
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border p-3">
      <div>
        <h3 className="font-bold text-brand-ink">Administrative KI-Konsole</h3>
        <p className="mt-1 text-xs text-muted-foreground">Meldungen und Bestellfälle prüft der KI-Autopilot oben automatisch. Ergebnisse landen in „Meldungen“, „Bestellfälle“ und „Moderation“.</p>
      </div>
      <form onSubmit={run} className="flex flex-col gap-2 sm:flex-row">
        <input value={command} onChange={(event) => setCommand(event.target.value)} placeholder="z. B. Alle inaktiven Produkte auflisten" className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm" />
        <button type="submit" disabled={!command.trim()} className="min-h-11 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground disabled:opacity-50">Ausführen</button>
      </form>
      <pre aria-live="polite" className="min-h-36 whitespace-pre-wrap rounded-xl bg-slate-950 p-3 font-mono text-xs leading-relaxed text-emerald-300">{logs.join("\n\n")}</pre>
    </section>
  );
}

function PauseMenu({
  onPause,
  onResume,
  active = false,
}: {
  onPause: (hours: number) => Promise<void>;
  onResume?: () => Promise<void>;
  active?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("1");
  const [unit, setUnit] = useState<"hours" | "days">("hours");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Aktion fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  function customHours() {
    const value = Math.round(Number(amount));
    if (!Number.isFinite(value) || value < 1) return null;
    const hours = unit === "days" ? value * 24 : value;
    return hours >= 1 && hours <= 24 * 365 ? hours : null;
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={busy}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-bold text-brand-ink transition hover:border-brand hover:text-brand disabled:opacity-60"
      >
        Pausieren
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-64 space-y-1 rounded-2xl border border-border bg-card p-2 shadow-xl">
          {([["1 Stunde", 1], ["1 Tag", 24], ["1 Woche", 168]] as const).map(([label, hours]) => (
            <button
              key={hours}
              type="button"
              disabled={busy}
              onClick={() => void run(() => onPause(hours))}
              className="block w-full rounded-xl px-3 py-2 text-left text-xs font-semibold text-brand-ink hover:bg-brand-soft disabled:opacity-60"
            >
              {label}
            </button>
          ))}
          {active && onResume && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(onResume)}
              className="block w-full rounded-xl px-3 py-2 text-left text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-60"
            >
              Pause beenden
            </button>
          )}
          <form
            className="flex gap-1 border-t border-border pt-2"
            onSubmit={(event) => {
              event.preventDefault();
              const hours = customHours();
              if (!hours) {
                toast.error("Bitte 1 Stunde bis 365 Tage angeben.");
                return;
              }
              void run(() => onPause(hours));
            }}
          >
            <input
              type="number"
              min={1}
              max={unit === "days" ? 365 : 8760}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              aria-label="Eigene Pause"
              className="min-h-10 w-16 rounded-xl border border-border bg-background px-2 text-xs text-foreground focus:border-brand focus:outline-none"
            />
            <select
              value={unit}
              onChange={(event) => setUnit(event.target.value === "days" ? "days" : "hours")}
              aria-label="Zeiteinheit"
              className="min-h-10 flex-1 rounded-xl border border-border bg-background px-2 text-xs text-foreground focus:border-brand focus:outline-none"
            >
              <option value="hours">Stunden</option>
              <option value="days">Tage</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="min-h-10 rounded-xl bg-brand px-3 text-xs font-bold text-primary-foreground disabled:opacity-60"
            >
              OK
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function Action({
  label,
  onClick,
  variant = "solid",
}: {
  label: React.ReactNode;
  onClick: () => Promise<void>;
  variant?: "solid" | "ghost" | "gold" | "verified" | "success" | "danger" | "admin";
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await onClick();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Aktion fehlgeschlagen");
        } finally {
          setBusy(false);
        }
      }}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-xs font-bold transition disabled:opacity-60 ${
        variant === "solid"
          ? "border-brand bg-brand text-primary-foreground"
          : variant === "gold"
          ? "border-gold bg-gold/20 text-gold-foreground hover:bg-gold/30"
          : variant === "verified"
          ? "border-emerald-500 bg-emerald-100 text-emerald-900 hover:bg-emerald-200"
          : variant === "success"
          ? "border-green-500 bg-green-100 text-green-900 hover:bg-green-200"
          : variant === "danger"
          ? "border-red-500 bg-red-100 text-red-900 hover:bg-red-200"
          : variant === "admin"
          ? "border-violet-500 bg-violet-100 text-violet-900 hover:bg-violet-200"
          : "border-border text-brand-ink hover:border-brand hover:text-brand"
      }`}
    >
      {label}
    </button>
  );
}

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { BadgeEuro, MessagesSquare, RotateCcw, Send, Store, Tag, Trash2, UserRoundX } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { blockUser } from "@/lib/chat.functions";
import { createOffer, fetchOffers, respondToOffer, type Offer } from "@/lib/offers.functions";
import {
  fetchConversations,
  fetchMessages,
  sendMessage,
  markConversationRead,
  deleteConversationForMe,
  restoreConversationForMe,
  type Conversation,
  type ChatMessage,
} from "@/lib/chat.functions";
import { getSupportResolution, setSupportResolution } from "@/lib/contact.functions";
import type { ContactStatus } from "@/lib/contact-rules";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/ConfirmDialog";

export const Route = createFileRoute("/_authenticated/nachrichten")({
  validateSearch: (search: Record<string, unknown>) => ({
    c: typeof search.c === "string" ? search.c : undefined,
    offer: search.offer === 1 || search.offer === "1" ? 1 : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Nachrichten — CreaHQ" },
      { name: "description", content: "Chatte direkt mit Shops und Käufer:innen auf CreaHQ." },
      { property: "og:title", content: "Nachrichten — CreaHQ" },
      { property: "og:description", content: "Chatte direkt mit Shops und Käufer:innen auf CreaHQ." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MessagesPage,
});

function timeShort(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
}

function MessagesPage() {
  const [askConfirm, , confirmDialog] = useConfirmDialog();
  const { c, offer } = Route.useSearch();
  const navigate = useNavigate();
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [convsLoading, setConvsLoading] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [msgLoading, setMsgLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [myId, setMyId] = useState<string | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerPrice, setOfferPrice] = useState("");
  const [offerNote, setOfferNote] = useState("");
  const [offerQty, setOfferQty] = useState("1");
  const [offerSending, setOfferSending] = useState(false);
  const [selectedListingImage, setSelectedListingImage] = useState<string | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const [chatActionBusy, setChatActionBusy] = useState<string | null>(null);
  const [supportResolution, setSupportResolutionState] = useState<{ contactMessageId: string; status: ContactStatus } | null>(null);
  const [resolutionBusy, setResolutionBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const active = useMemo(() => convs.find((x) => x.id === c) ?? null, [convs, c]);
  const firstOfferMessage = useMemo(() => {
    const first = new Map<string, string>();
    for (const message of messages) {
      if (message.offer_id && !first.has(message.offer_id)) {
        first.set(message.offer_id, message.id);
      }
    }
    return first;
  }, [messages]);
  const visibleConvs = useMemo(() => convs.filter((conversation) => {
    const deletedAt = myId === conversation.buyer_id
      ? conversation.buyer_deleted_at
      : conversation.seller_deleted_at;
    if (showTrash) return deletedAt !== null;
    return deletedAt === null && (conversation.last_message_preview !== null || conversation.id === c);
  }), [convs, c, myId, showTrash]);
  const listingImages = active
    ? [...new Set([active.listing_cover, ...active.listing_images].filter((image): image is string => !!image))]
    : [];
  const activeDeletedAt = active && myId
    ? myId === active.buyer_id ? active.buyer_deleted_at : active.seller_deleted_at
    : null;
  const selectedImage = selectedListingImage && listingImages.includes(selectedListingImage)
    ? selectedListingImage
    : listingImages[0];
  const formatPrice = (amount: number) =>
    new Intl.NumberFormat("de-DE", {
      style: "currency",
      currency: active?.listing_currency || "EUR",
    }).format(amount / 100);

  useEffect(() => {
    if (c && offer === 1) setOfferOpen(true);
  }, [c, offer]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setMyId(data.user?.id ?? null));
  }, []);

  useEffect(() => {
    fetchConversations()
      .then(setConvs)
      .catch((e) => toast.error(e instanceof Error ? e.message : "Chats konnten nicht geladen werden."))
      .finally(() => setConvsLoading(false));
  }, []);

  useEffect(() => {
    if (!c) {
      setMessages([]);
      setOffers([]);
      setOfferOpen(false);
      return;
    }
    setMessages([]);
    setMsgLoading(true);
    fetchMessages(c)
      .then(setMessages)
      .catch((e) => toast.error(e instanceof Error ? e.message : "Nachrichten konnten nicht geladen werden."))
      .finally(() => setMsgLoading(false));

    const channel = supabase
      .channel(`messages:${c}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${c}` },
        (payload) => {
          const incoming = payload.new as ChatMessage;
          setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
              if (incoming.offer_id) {
                fetchOffers(c).then(setOffers).catch(() => toast.error("Angebote konnten nicht aktualisiert werden."));
              }
              setConvs((current) => current.map((conv) => conv.id === c
                ? { ...conv, last_message_at: incoming.created_at, last_message_preview: incoming.body, has_unread: incoming.sender_id !== myId }
                : conv));
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "messages", filter: `conversation_id=eq.${c}` },
        (payload) => {
          const deletedId = String((payload.old as { id?: string }).id ?? "");
          if (deletedId) setMessages((prev) => prev.filter((message) => message.id !== deletedId));
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [c, myId]);

  useEffect(() => {
    if (!c) return;
    fetchOffers(c)
      .then(setOffers)
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : "Angebote konnten nicht geladen werden."));
  }, [c]);

  useEffect(() => {
    setSupportResolutionState(null);
    if (!c) return;
    let cancelled = false;
    getSupportResolution({ data: { conversationId: c } })
      .then((result) => {
        if (!cancelled) setSupportResolutionState(result);
      })
      .catch((error: unknown) => console.warn("Support-Status konnte nicht geladen werden.", error));
    return () => {
      cancelled = true;
    };
  }, [c]);

  async function answerSupportResolution(solved: boolean) {
    if (!c || resolutionBusy) return;
    setResolutionBusy(true);
    try {
      const result = await setSupportResolution({ data: { conversationId: c, solved } });
      setSupportResolutionState((current) => (current ? { ...current, status: result.status } : current));
      toast.success(solved ? "Danke! Als gelöst markiert." : "Danke, das Team meldet sich persönlich.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Antwort konnte nicht gespeichert werden.");
    } finally {
      setResolutionBusy(false);
    }
  }

  useEffect(() => {
    if (!c || !myId || convsLoading || !active?.has_unread) return;
    markConversationRead(c)
      .then(() => setConvs((current) => current.map((conv) => conv.id === c ? { ...conv, has_unread: false } : conv)))
      .catch((error: unknown) => console.warn("markConversationRead skipped", error));
  }, [c, myId, convsLoading, active?.has_unread]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!c || !draft.trim() || sending) return;
    const text = draft.trim();
    setDraft("");
    setSending(true);
    try {
      const saved = await sendMessage(c, text);
      setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
      setConvs((prev) =>
        [...prev]
          .map((conv) => conv.id === c ? { ...conv, last_message_at: saved.created_at, last_message_preview: text, has_unread: false } : conv)
          .sort((a, b) => a.id === c ? -1 : b.id === c ? 1 : b.last_message_at.localeCompare(a.last_message_at)),
      );
    } catch (err) {
      setDraft(text);
      toast.error(err instanceof Error ? err.message : "Senden fehlgeschlagen");
    } finally {
      setSending(false);
    }
  }

  async function changeConversationTrash(conversation: Conversation) {
    if (!myId || chatActionBusy) return;
    setChatActionBusy(conversation.id);
    try {
      if (showTrash) {
        await restoreConversationForMe(conversation.id);
        toast.success("Chat wiederhergestellt.");
      } else {
        await deleteConversationForMe(conversation.id);
        toast.success("Chat ist 30 Tage in deinem Papierkorb. Der andere Teilnehmer behält seine Kopie.");
        if (c === conversation.id) {
          await navigate({ to: "/nachrichten", search: { c: undefined, offer: undefined } });
        }
      }
      const refreshed = await fetchConversations();
      setConvs(refreshed);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Chat konnte nicht geändert werden.");
    } finally {
      setChatActionBusy(null);
    }
  }

  async function submitOffer(e: React.FormEvent) {
    e.preventDefault();
    if (!active?.listing_id || !c || offerSending) return;
    const price = Number(offerPrice.replace(",", "."));
    if (!Number.isFinite(price) || price <= 0) {
      toast.error("Bitte gib einen gültigen Preis ein.");
      return;
    }

    setOfferSending(true);
    try {
      await createOffer({
        conversationId: c,
        listingId: active.listing_id,
        sellerId: active.seller_id,
        buyerId: active.buyer_id,
        priceCents: Math.round(price * 100),
        qty: active.listing_kind === "digital" ? 1 : Math.max(1, Number(offerQty) || 1),
        note: offerNote,
      });
      const [nextMessages, nextOffers] = await Promise.all([fetchMessages(c), fetchOffers(c)]);
      setMessages(nextMessages);
      setOffers(nextOffers);
      setOfferOpen(false);
      setOfferPrice("");
      setOfferNote("");
      setOfferQty("1");
      toast.success("Preisvorschlag gesendet.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Preisvorschlag konnte nicht gesendet werden.");
    } finally {
      setOfferSending(false);
    }
  }

  async function handleBlock() {
    if (!active) return;
    if (!(await askConfirm({ title: "Nutzer blockieren?", description: `Möchtest du ${active.other_name} blockieren?`, confirmLabel: "Blockieren" }))) return;
    try {
      await blockUser(active.other_id);
      toast.success("Nutzer wurde blockiert.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nutzer konnte nicht blockiert werden.");
    }
  }

  async function answerOffer(offer: Offer, accept: boolean) {
    try {
      await respondToOffer(offer.id, accept);
      const [nextMessages, nextOffers] = await Promise.all([fetchMessages(c!), fetchOffers(c!)]);
      setMessages(nextMessages);
      setOffers(nextOffers);
      toast.success(accept ? "Preisvorschlag angenommen." : "Preisvorschlag abgelehnt.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Angebot konnte nicht bearbeitet werden.");
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1680px] px-2 py-4 sm:px-4 sm:py-6 lg:px-6">
      {confirmDialog}
      <h1 className="mb-4 font-display text-3xl font-black text-brand-ink xl:text-4xl 2xl:text-5xl">Nachrichten</h1>

      <div className="grid min-w-0 gap-4 md:grid-cols-[18rem_minmax(0,1fr)] lg:grid-cols-[17rem_minmax(0,1fr)_16rem] xl:grid-cols-[minmax(16rem,0.9fr)_minmax(0,2.4fr)_minmax(18rem,1fr)] xl:gap-6 2xl:gap-8">
        {/* Chatliste */}
        <aside className={`${c ? "hidden md:block" : "block"} rounded-[2rem] border border-border bg-card p-2 xl:sticky xl:top-4 xl:max-h-[calc(100vh-7rem)] xl:min-h-[70vh] xl:p-3`}>
          <div className="mb-2 flex gap-2 px-1">
            <button type="button" onClick={() => setShowTrash(false)} aria-pressed={!showTrash} className={`min-h-10 flex-1 rounded-full px-3 text-xs font-bold ${!showTrash ? "bg-brand text-primary-foreground" : "border border-border text-muted-foreground"}`}>
              Chats
            </button>
            <button type="button" onClick={() => setShowTrash(true)} aria-pressed={showTrash} className={`min-h-10 flex-1 rounded-full px-3 text-xs font-bold ${showTrash ? "bg-brand text-primary-foreground" : "border border-border text-muted-foreground"}`}>
              Papierkorb
            </button>
          </div>
          {convsLoading ? (
            <div className="space-y-2 p-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-16 animate-pulse rounded-2xl bg-brand-soft/50" />
              ))}
            </div>
          ) : visibleConvs.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-brand-soft text-brand">
                <MessagesSquare className="h-6 w-6" />
              </div>
              <p className="text-sm font-bold text-brand-ink">{showTrash ? "Papierkorb ist leer" : "Noch keine Chats"}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {showTrash ? "Gelöschte Chats bleiben hier 30 Tage wiederherstellbar." : "Öffne einen Shop oder ein Produkt und schreibe dem Creator."}
              </p>
            </div>
          ) : (
            <ul className="max-h-[70vh] space-y-1 overflow-y-auto xl:max-h-[calc(100vh-9rem)]">
              {visibleConvs.map((conv) => {
                const isActive = conv.id === c;
                return (
                  <li key={conv.id}>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => navigate({ to: "/nachrichten", search: { c: conv.id, offer: undefined } })}
                        className={`flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors ${
                          isActive ? "bg-brand text-primary-foreground" : "hover:bg-brand-soft/60"
                        }`}
                      >
                        <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand-soft">
                          {conv.listing_cover ? (
                            <img src={conv.listing_cover} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <Store className="h-5 w-5 text-brand" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-bold xl:text-base">{conv.other_name}</span>
                            <span className={`shrink-0 text-xs xl:text-xs ${isActive ? "opacity-80" : "text-muted-foreground"}`}>
                              {timeShort(conv.last_message_at)}
                            </span>
                          </span>
                          <span className={`mt-0.5 block truncate text-xs xl:text-sm ${isActive ? "opacity-90" : "text-muted-foreground"}`}>
                            {conv.last_message_preview ?? conv.listing_title ?? "Shop-Chat"}
                          </span>
                        </span>
                        {conv.has_unread && <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${isActive ? "bg-primary-foreground" : "bg-brand"}`} aria-label="Ungelesene Nachricht" />}
                      </button>
                      <button
                        type="button"
                        disabled={chatActionBusy === conv.id}
                        onClick={() => void changeConversationTrash(conv)}
                        aria-label={showTrash ? "Chat wiederherstellen" : "Chat in den Papierkorb verschieben"}
                        title={showTrash ? "Wiederherstellen" : "In den Papierkorb"}
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-brand-soft hover:text-brand disabled:opacity-50"
                      >
                        {showTrash ? <RotateCcw className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Chatfenster */}
        {!c ? (
          <div className="hidden place-items-center rounded-[2rem] border border-dashed border-border bg-card p-10 text-center md:grid">
            <div>
              <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-brand-soft text-brand">
                <MessagesSquare className="h-7 w-7" />
              </div>
              <h2 className="font-display text-xl font-black text-brand-ink">Wähle einen Chat</h2>
              <p className="mt-1 text-sm text-muted-foreground">Links auswählen oder über ein Produkt starten.</p>
            </div>
          </div>
        ) : (
          <section className="flex min-h-[65vh] min-w-0 flex-col overflow-hidden rounded-[2rem] border border-border bg-card xl:min-h-[72vh]">
            <header className="flex items-center gap-3 border-b border-border bg-brand-soft/30 px-4 py-3 xl:px-6 xl:py-4">
              <button
                type="button"
                onClick={() => navigate({ to: "/nachrichten", search: { c: undefined, offer: undefined } })}
                className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand-soft md:pointer-events-none"
                aria-label="Zurück zur Chatliste"
              >
                {active?.listing_cover ? (
                  <img src={active.listing_cover} alt="" className="h-full w-full object-cover" />
                ) : (
                  <Store className="h-5 w-5 text-brand" />
                )}
              </button>
              <div className="min-w-0">
                {active?.other_handle ? (
                  <Link
                    to="/shop/$handle"
                    params={{ handle: active.other_handle }}
                    className="block truncate font-display text-lg font-black text-brand-ink hover:text-brand xl:text-xl"
                  >
                    {active.other_name}
                  </Link>
                ) : (
                  <div className="truncate font-display text-lg font-black text-brand-ink xl:text-xl">
                    {active?.other_name ?? "Chat"}
                  </div>
                )}
                {active?.listing_id ? (
                  <Link
                    to="/listing/$id"
                    params={{ id: active.listing_id }}
                    className="block truncate text-xs font-semibold text-muted-foreground hover:text-brand"
                  >
                    {active.listing_title ?? "Produkt"}
                  </Link>
                ) : (
                  <div className="text-xs text-muted-foreground">Shop-/Profil-Chat</div>
                )}
              </div>
              {active && (
                <>
                <button
                  type="button"
                  onClick={() => void changeConversationTrash(active)}
                  disabled={chatActionBusy === active.id}
                  aria-label={activeDeletedAt ? "Chat wiederherstellen" : "Chat in den Papierkorb verschieben"}
                  title={activeDeletedAt ? "Chat wiederherstellen" : "Chat in den Papierkorb verschieben"}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border text-muted-foreground hover:bg-brand-soft hover:text-brand disabled:opacity-50"
                >
                  {activeDeletedAt ? <RotateCcw className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleBlock}
                  className="ml-auto inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-destructive/40 px-3 text-xs font-bold text-destructive hover:bg-destructive/5"
                >
                  <UserRoundX className="h-4 w-4" />
                  <span className="hidden sm:inline">Nutzer blockieren</span>
                </button>
                </>
              )}
            </header>

            <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4 xl:space-y-4 xl:p-6 2xl:p-8">
              {msgLoading ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className={`h-10 w-2/3 animate-pulse rounded-2xl bg-brand-soft/50 ${i % 2 ? "ml-auto" : ""}`}
                    />
                  ))}
                </div>
              ) : messages.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground">
                  Noch keine Nachrichten.
                </div>
              ) : (
                messages.map((m) => {
                  const offer = m.offer_id ? offers.find((item) => item.id === m.offer_id) : undefined;
                  if (m.offer_id && firstOfferMessage.get(m.offer_id) !== m.id) {
                    return (
                      <div key={m.id} className="my-1 flex justify-center">
                        <span className="rounded-full bg-surface px-3 py-1 text-xs font-bold text-muted-foreground">
                          {m.body} · {timeShort(m.created_at)}
                        </span>
                      </div>
                    );
                  }
                  if (m.offer_id && !offer) {
                    return (
                      <div key={m.id} className="flex justify-center">
                        <span className="rounded-full bg-surface px-3 py-1 text-xs text-muted-foreground">{m.body}</span>
                      </div>
                    );
                  }
                  if (offer) {
                    const mine = offer.created_by === myId;
                    const expired = new Date(offer.expires_at) <= new Date();
                    const status = offer.withdrawn_at ? "Zurückgezogen" : offer.accepted_at ? "Angenommen" : offer.declined_at ? "Abgelehnt" : expired ? "Abgelaufen" : "Offen";
                    const canAnswer = !mine && status === "Offen";
                    return (
                      <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                        <div className="w-full max-w-xl rounded-3xl border-2 border-brand/30 bg-brand-soft/40 p-4 xl:p-6">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand"><BadgeEuro className="h-4 w-4" /> {mine ? "Dein Preisvorschlag" : "Preisvorschlag"}</span>
                            <span className="rounded-full bg-card px-2.5 py-0.5 text-xs font-bold">{status}</span>
                          </div>
                          <p className="mt-2 font-display text-2xl font-black text-brand-ink xl:text-3xl">{formatPrice(offer.price_cents)}</p>
                          <p className="text-xs text-muted-foreground">{active?.listing_kind === "digital" ? "Gesamtpreis · digitales Produkt" : `${offer.qty}× Gesamtpreis`}</p>
                          {offer.note && <p className="mt-2 text-sm text-brand-ink">{offer.note}</p>}
                          {canAnswer && (
                            <div className="mt-3 flex gap-2">
                              <button type="button" onClick={() => void answerOffer(offer, true)} className="min-h-10 flex-1 rounded-full bg-brand px-3 text-xs font-bold text-primary-foreground">Annehmen</button>
                              <button type="button" onClick={() => void answerOffer(offer, false)} className="min-h-10 flex-1 rounded-full border border-border px-3 text-xs font-bold">Ablehnen</button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }
                  const mine = m.sender_id === myId;
                  return (
                    <div key={m.id} className={`flex w-full min-w-0 ${mine ? "justify-end" : "justify-start"}`}>
                      <div className={`flex min-w-0 max-w-[85%] items-end gap-1.5 sm:max-w-[75%] ${mine ? "flex-row-reverse" : ""}`}>
                        <div className={`min-w-0 rounded-2xl px-4 py-2 text-sm shadow-sm [word-break:break-word] xl:px-5 xl:py-3 xl:text-base ${
                          mine ? "rounded-br-md bg-brand text-primary-foreground" : "rounded-bl-md bg-surface text-brand-ink"
                        }`}>
                          <p className="whitespace-pre-wrap">{m.body}</p>
                          <p className={`mt-1 text-xs ${mine ? "opacity-75" : "text-muted-foreground"}`}>
                            {timeShort(m.created_at)}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {supportResolution && supportResolution.status !== "closed" && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-brand-soft/30 px-3 py-2.5 xl:px-4">
                <p className="text-xs font-bold text-brand-ink sm:text-sm">Ist dein Problem gelöst?</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={resolutionBusy}
                    onClick={() => void answerSupportResolution(true)}
                    className="min-h-9 rounded-full bg-brand px-3 text-xs font-bold text-primary-foreground disabled:opacity-50"
                  >
                    Problem gelöst
                  </button>
                  <button
                    type="button"
                    disabled={resolutionBusy}
                    onClick={() => void answerSupportResolution(false)}
                    className="min-h-9 rounded-full border border-border bg-card px-3 text-xs font-bold text-brand-ink disabled:opacity-50"
                  >
                    Noch nicht gelöst
                  </button>
                </div>
              </div>
            )}
            {supportResolution?.status === "closed" && (
              <p className="border-t border-border px-4 py-2 text-xs font-semibold text-emerald-700">
                Problem als gelöst markiert.
              </p>
            )}

            {offerOpen && active?.listing_id && (
              <form onSubmit={submitOffer} className="space-y-2 border-t border-border bg-brand-soft/30 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-brand-ink">Neuen Preis vorschlagen</span>
                  <button type="button" onClick={() => setOfferOpen(false)} aria-label="Preisvorschlag schließen" className="grid h-9 w-9 place-items-center rounded-full hover:bg-card">×</button>
                </div>
                <div className="flex gap-2">
                  <input inputMode="decimal" value={offerPrice} onChange={(event) => setOfferPrice(event.target.value)} placeholder="Preis in €" className="min-h-11 min-w-0 flex-1 rounded-full border border-border bg-background px-4 text-sm" required />
                  {active.listing_kind !== "digital" && <input type="number" min={1} value={offerQty} onChange={(event) => setOfferQty(event.target.value)} aria-label="Menge" className="min-h-11 w-20 rounded-full border border-border bg-background px-3 text-sm" />}
                </div>
                <input value={offerNote} onChange={(event) => setOfferNote(event.target.value)} placeholder="Notiz (optional)" className="min-h-11 w-full rounded-full border border-border bg-background px-4 text-sm" />
                <button type="submit" disabled={offerSending} className="min-h-11 w-full rounded-full bg-brand text-sm font-bold text-primary-foreground disabled:opacity-60">{offerSending ? "Wird gesendet …" : "Vorschlag senden"}</button>
              </form>
            )}

            <form onSubmit={submit} className="flex gap-2 border-t border-border p-3 xl:gap-3 xl:p-4">
              {active?.listing_id && (
                <button type="button" onClick={() => setOfferOpen((open) => !open)} aria-label="Preis vorschlagen" title="Preis vorschlagen" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-brand text-brand">
                  <Tag className="h-4 w-4" />
                </button>
              )}
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Nachricht schreiben …"
                className="min-h-11 flex-1 rounded-full border border-border bg-background px-4 py-2.5 text-sm focus:border-brand focus:outline-none xl:min-h-12 xl:px-5 xl:text-base"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                aria-label="Nachricht senden"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand text-primary-foreground transition-transform hover:scale-105 disabled:opacity-50 xl:h-12 xl:w-12"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </section>
        )}
        <aside className={`${c ? "block" : "hidden"} rounded-[2rem] border border-border bg-card p-4 lg:block xl:sticky xl:top-4 xl:max-h-[calc(100vh-7rem)] xl:overflow-y-auto xl:p-5 2xl:p-6`}>
          {active?.listing_id ? (
            <div className="space-y-4 xl:space-y-5">
              <span className="grid aspect-[4/3] place-items-center overflow-hidden rounded-2xl bg-brand-soft">
                {selectedImage ? <img src={selectedImage} alt={active.listing_title ?? "Produktbild"} className="h-full w-full object-cover" /> : <Store className="h-10 w-10 text-brand" />}
              </span>
              {listingImages.length > 1 && (
                <div className="grid grid-cols-4 gap-2">
                  {listingImages.slice(0, 8).map((image) => (
                    <button
                      key={image}
                      type="button"
                      onClick={() => setSelectedListingImage(image)}
                      aria-label={`Produktbild ${listingImages.indexOf(image) + 1} anzeigen`}
                      className={`aspect-square overflow-hidden rounded-xl border-2 ${selectedImage === image ? "border-brand" : "border-border"}`}
                    >
                      <img src={image} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Besprochener Artikel</p>
                <h2 className="mt-1 font-display text-lg font-bold text-brand-ink xl:text-2xl">{active.listing_title ?? "Produkt"}</h2>
                {active.listing_price_cents !== null && <p className="mt-2 text-xl font-black text-brand xl:text-2xl">{formatPrice(active.listing_price_cents)}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {active.listing_category && <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand xl:text-sm">{active.listing_category}</span>}
                <span className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-muted-foreground xl:text-sm">
                  {active.listing_kind === "digital" ? "Digitales Produkt" : "Physisches Produkt"}
                </span>
              </div>
              <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground xl:text-base">
                {active.listing_description || "Keine Produktbeschreibung hinterlegt."}
              </p>
              <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-brand-soft/40 p-4 text-sm xl:text-base">
                {active.listing_kind === "digital" ? (
                  <div className="col-span-2">
                    <dt className="text-xs font-semibold text-muted-foreground xl:text-sm">Lieferung</dt>
                    <dd className="mt-0.5 font-semibold text-brand-ink">Sofortiger digitaler Download</dd>
                  </div>
                ) : (
                  <>
                    <div>
                      <dt className="text-xs font-semibold text-muted-foreground xl:text-sm">Versand</dt>
                      <dd className="mt-0.5 font-semibold text-brand-ink">{active.listing_shipping_mode === "extra" ? "Zusätzlich" : "Inklusive"}</dd>
                    </div>
                    {active.listing_shipping_mode === "extra" && active.listing_shipping_price_cents !== null && (
                      <div>
                        <dt className="text-xs font-semibold text-muted-foreground xl:text-sm">Versandkosten</dt>
                        <dd className="mt-0.5 font-semibold text-brand-ink">{formatPrice(active.listing_shipping_price_cents)}</dd>
                      </div>
                    )}
                    {active.listing_shipping_carrier && (
                      <div>
                        <dt className="text-xs font-semibold text-muted-foreground xl:text-sm">Versanddienst</dt>
                        <dd className="mt-0.5 font-semibold text-brand-ink">{active.listing_shipping_carrier}</dd>
                      </div>
                    )}
                    {active.listing_processing_time && (
                      <div>
                        <dt className="text-xs font-semibold text-muted-foreground xl:text-sm">Bearbeitungszeit</dt>
                        <dd className="mt-0.5 font-semibold text-brand-ink">{active.listing_processing_time}</dd>
                      </div>
                    )}
                  </>
                )}
                {active.listing_location && (
                  <div>
                    <dt className="text-xs font-semibold text-muted-foreground xl:text-sm">Ort</dt>
                    <dd className="mt-0.5 font-semibold text-brand-ink">{active.listing_location}</dd>
                  </div>
                )}
                {active.listing_condition && (
                  <div>
                    <dt className="text-xs font-semibold text-muted-foreground xl:text-sm">Zustand</dt>
                    <dd className="mt-0.5 font-semibold text-brand-ink">{active.listing_condition}</dd>
                  </div>
                )}
                {active.listing_stock !== null && (
                  <div>
                    <dt className="text-xs font-semibold text-muted-foreground xl:text-sm">Verfügbar</dt>
                    <dd className="mt-0.5 font-semibold text-brand-ink">{active.listing_stock} Stück</dd>
                  </div>
                )}
              </dl>
              {(active.seller_name || active.seller_handle || active.seller_bio) && (
                <div className="flex items-start gap-3 border-t border-border pt-4">
                  {active.seller_avatar ? (
                    <img src={active.seller_avatar} alt="" className="h-11 w-11 rounded-full object-cover" />
                  ) : (
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand"><Store className="h-5 w-5" /></span>
                  )}
                  <div className="min-w-0">
                    {active.seller_handle ? (
                      <Link to="/shop/$handle" params={{ handle: active.seller_handle }} className="font-bold text-brand hover:underline xl:text-base">
                        {active.seller_name ?? `@${active.seller_handle}`}
                      </Link>
                    ) : (
                      <p className="font-bold text-brand-ink">{active.seller_name}</p>
                    )}
                    {active.seller_bio && <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-muted-foreground xl:text-sm">{active.seller_bio}</p>}
                  </div>
                </div>
              )}
              <Link to="/listing/$id" params={{ id: active.listing_id }} className="flex min-h-11 items-center justify-center rounded-full border border-border px-3 text-center text-sm font-bold text-brand-ink hover:border-brand xl:text-base">Zum Produkt</Link>
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">Wähle einen Produkt-Chat, um Artikeldetails und Preisvorschläge zu sehen.</p>
          )}
        </aside>
      </div>
    </div>
  );
}

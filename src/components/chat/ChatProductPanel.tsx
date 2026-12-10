import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Download, Package, Store, Tag } from "lucide-react";
import type { Conversation } from "@/lib/chat.functions";

type Props = {
  conversation: Conversation | null;
  /** When provided, the offer button opens the inline form instead of navigating to the chat page. */
  onOffer?: () => void;
};

function formatPrice(cents: number) {
  return cents === 0 ? "Kostenlos" : `${(cents / 100).toFixed(2).replace(".", ",")} €`;
}

export function ChatProductPanel({ conversation, onOffer }: Props) {
  const images = conversation
    ? [...new Set([conversation.listing_cover, ...conversation.listing_images].filter((src): src is string => !!src))].slice(0, 5)
    : [];
  const [selected, setSelected] = useState(0);

  if (!conversation?.listing_id) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-4 py-10 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-brand-soft text-brand">
          <Package className="h-7 w-7" />
        </span>
        <p className="text-sm text-muted-foreground text-pretty">
          Wähle einen Produkt-Chat, um Artikeldetails und Preisvorschläge zu sehen.
        </p>
      </div>
    );
  }

  const mainImage = images[Math.min(selected, Math.max(images.length - 1, 0))];
  const isDigital = conversation.listing_kind === "digital";
  const isUnavailable = conversation.listing_status !== null && conversation.listing_status !== "published";
  const canOffer = !isUnavailable && (conversation.listing_price_cents ?? 0) > 0;

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="grid aspect-[4/3] place-items-center overflow-hidden rounded-2xl bg-brand-soft">
          {mainImage ? (
            <img src={mainImage} alt={conversation.listing_title ?? "Produktbild"} className="h-full w-full object-cover" />
          ) : (
            <Store className="h-10 w-10 text-brand" />
          )}
        </div>
        {images.length > 1 && (
          <div className="flex gap-2">
            {images.map((src, index) => (
              <button
                key={src}
                type="button"
                onClick={() => setSelected(index)}
                aria-label={`Bild ${index + 1} anzeigen`}
                aria-pressed={index === selected}
                className={`h-12 w-12 shrink-0 overflow-hidden rounded-xl border-2 transition-colors ${
                  index === selected ? "border-brand" : "border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                <img src={src} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Besprochener Artikel</p>
        <h2 className="font-display text-xl font-black leading-tight text-brand-ink text-balance">
          {conversation.listing_title ?? "Produkt"}
        </h2>
        {conversation.listing_price_cents !== null && (
          <p className="font-display text-3xl font-black text-brand">{formatPrice(conversation.listing_price_cents)}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">
            {isDigital ? <Download className="h-3.5 w-3.5" /> : <Package className="h-3.5 w-3.5" />}
            {isDigital ? "Digitaler Download" : "Dienstleistung"}
          </span>
          {conversation.listing_category && (
            <span className="rounded-full bg-surface px-3 py-1 text-xs font-bold text-brand-ink">{conversation.listing_category}</span>
          )}
          {isUnavailable && (
            <span className="rounded-full bg-destructive/10 px-3 py-1 text-xs font-bold text-destructive">Nicht mehr verfügbar</span>
          )}
        </div>
      </div>

      {conversation.listing_description && (
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Beschreibung</p>
          <p className="line-clamp-6 whitespace-pre-line text-sm leading-relaxed text-brand-ink">
            {conversation.listing_description}
          </p>
        </div>
      )}

      <div className="flex items-center gap-3 rounded-2xl bg-surface p-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
          <Store className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">Chat mit</p>
          <p className="truncate text-sm font-bold text-brand-ink">{conversation.other_name}</p>
        </div>
        {conversation.other_handle && (
          <Link
            to="/shop/$handle"
            params={{ handle: conversation.other_handle }}
            className="shrink-0 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-bold text-brand-ink hover:border-brand hover:text-brand"
          >
            Shop
          </Link>
        )}
      </div>

      <div className="mt-auto flex flex-col gap-2">
        <Link
          to="/listing/$id"
          params={{ id: conversation.listing_id }}
          className="flex min-h-11 items-center justify-center rounded-full border border-border px-3 text-sm font-bold text-brand-ink hover:border-brand hover:text-brand"
        >
          Zum Produkt
        </Link>
        {canOffer &&
          (onOffer ? (
            <button
              type="button"
              onClick={onOffer}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-brand px-3 text-sm font-bold text-primary-foreground hover:opacity-90"
            >
              <Tag className="h-4 w-4" /> Preisvorschlag
            </button>
          ) : (
            <Link
              to="/chat/$id"
              params={{ id: conversation.id }}
              search={{ offer: 1 }}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-brand px-3 text-sm font-bold text-primary-foreground hover:opacity-90"
            >
              <Tag className="h-4 w-4" /> Preisvorschlag
            </Link>
          ))}
      </div>
    </div>
  );
}

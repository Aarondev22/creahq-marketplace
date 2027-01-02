import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { validateTipCents } from "@/lib/fees";
import type { LicenseType } from "@/lib/license-pricing";

export type CartItem = {
  id: string;
  title: string;
  price_cents: number;
  /** Basispreis vor Lizenzaufpreis (nur bei Legacy-Wunschpreis nötig). */
  base_price_cents?: number;
  cover_url: string | null;
  qty: number;
  kind?: "digital" | "service";
  /** Gewähltes Service-Paket (Basic, Standard oder Premium). */
  package_id?: string;
  package_name?: string;
  price_model?: "fixed" | "pwyw";
  billing_interval?: "one_time" | "monthly";
  license_type?: LicenseType;
  tip_cents?: number;
  /** Gesetzt, wenn der Artikel zu einem angenommenen Preisvorschlag gekauft wird. */
  offer_id?: string;
  /** Gesetzt, wenn der Artikel als Zusatz-Empfehlung zum Ausgangsprodukt gekauft wird. */
  order_bump_source_listing_id?: string;
};

const LS_CART = "creahq:cart";

type CartContextType = {
  items: CartItem[];
  addItem: (item: Omit<CartItem, "qty">) => void;
  addOfferItem: (item: CartItem & { offer_id: string }) => void;
  removeItem: (id: string) => void;
  setQty: (id: string, qty: number) => void;
  setItemTip: (id: string, tipCents: number) => void;
  clear: () => void;
  totalCents: number;
  totalCount: number;
};

const CartContext = createContext<CartContextType | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_CART);
      if (raw) {
        const storedItems: CartItem[] = JSON.parse(raw);
        if (Array.isArray(storedItems)) {
          setItems(storedItems.map((item) => ({
            ...item,
            tip_cents: validateTipCents(item.tip_cents ?? 0) === null ? item.tip_cents ?? 0 : 0,
          })));
        }
      }
    } catch { /* noop */ }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(LS_CART, JSON.stringify(items)); } catch { /* quota */ }
  }, [items, hydrated]);

  function addItem(item: Omit<CartItem, "qty">) {
    setItems((prev) => {
      const existing = prev.find((x) => x.id === item.id);
      if (existing) {
        return prev.map((x) =>
          x.id === item.id
            ? {
                ...x,
                ...item,
                tip_cents: item.tip_cents ?? x.tip_cents ?? 0,
                qty: item.kind === "digital" || x.kind === "digital" || item.kind === "service" || x.kind === "service" ? 1 : x.qty + 1,
              }
            : x,
        );
      }
      return [...prev, { ...item, tip_cents: item.tip_cents ?? 0, qty: 1 }];
    });
  }

  function addOfferItem(item: CartItem & { offer_id: string }) {
    setItems((prev) => [
      ...prev.filter((x) => x.id !== item.id),
      { ...item, tip_cents: item.tip_cents ?? 0 },
    ]);
  }

  function removeItem(id: string) {
    setItems((prev) =>
      prev
        .filter((x) => x.id !== id)
        .map((x) =>
          x.order_bump_source_listing_id === id
            ? { ...x, order_bump_source_listing_id: undefined }
            : x,
        ),
    );
  }

  function setQty(id: string, qty: number) {
    if (qty < 1) return removeItem(id);
    setItems((prev) =>
      prev.map((x) => {
        if (x.id !== id || x.offer_id) return x;
        return { ...x, qty: x.kind === "digital" || x.kind === "service" ? 1 : Math.max(1, qty) };
      }),
    );
  }

  function setItemTip(id: string, tipCents: number) {
    if (validateTipCents(tipCents)) return;
    setItems((prev) => prev.map((item) => (
      item.id === id ? { ...item, tip_cents: tipCents } : item
    )));
  }

  function clear() {
    setItems([]);
  }

  const totalCents = items.reduce((sum, i) => sum + i.price_cents * i.qty, 0);
  const totalCount = items.reduce((sum, i) => sum + i.qty, 0);

  return (
    <CartContext.Provider value={{ items, addItem, addOfferItem, removeItem, setQty, setItemTip, clear, totalCents, totalCount }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart muss innerhalb von CartProvider verwendet werden");
  return ctx;
}

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type CartItem = {
  id: string;
  title: string;
  price_cents: number;
  cover_url: string | null;
  qty: number;
  kind?: "digital" | "service";
  price_model?: "fixed" | "pwyw";
  /** Gesetzt, wenn der Artikel zu einem angenommenen Preisvorschlag gekauft wird. */
  offer_id?: string;
};

const LS_CART = "creahq:cart";

type CartContextType = {
  items: CartItem[];
  addItem: (item: Omit<CartItem, "qty">) => void;
  addOfferItem: (item: CartItem & { offer_id: string }) => void;
  removeItem: (id: string) => void;
  setQty: (id: string, qty: number) => void;
  clear: () => void;
  totalCents: number;
  totalCount: number;
};

const CartContext = createContext<CartContextType | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_CART);
      if (raw) setItems(JSON.parse(raw));
    } catch { /* noop */ }
  }, []);

  useEffect(() => {
    try { localStorage.setItem(LS_CART, JSON.stringify(items)); } catch { /* quota */ }
  }, [items]);

  function addItem(item: Omit<CartItem, "qty">) {
    setItems((prev) => {
      const existing = prev.find((x) => x.id === item.id);
      if (existing) {
        return prev.map((x) =>
          x.id === item.id
            ? { ...x, ...item, qty: item.kind === "digital" || x.kind === "digital" ? 1 : x.qty + 1 }
            : x,
        );
      }
      return [...prev, { ...item, qty: 1 }];
    });
  }

  function addOfferItem(item: CartItem & { offer_id: string }) {
    setItems((prev) => [...prev.filter((x) => x.id !== item.id), item]);
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((x) => x.id !== id));
  }

  function setQty(id: string, qty: number) {
    if (qty < 1) return removeItem(id);
    setItems((prev) =>
      prev.map((x) => {
        if (x.id !== id || x.offer_id) return x;
        return { ...x, qty: x.kind === "digital" ? 1 : Math.max(1, qty) };
      }),
    );
  }

  function clear() {
    setItems([]);
  }

  const totalCents = items.reduce((sum, i) => sum + i.price_cents * i.qty, 0);
  const totalCount = items.reduce((sum, i) => sum + i.qty, 0);

  return (
    <CartContext.Provider value={{ items, addItem, addOfferItem, removeItem, setQty, clear, totalCents, totalCount }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart muss innerhalb von CartProvider verwendet werden");
  return ctx;
}

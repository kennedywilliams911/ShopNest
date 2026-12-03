"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getProductBySlug } from "./api";
import type { StoreProduct } from "./data";
import { trackAnalyticsEvent } from "./analytics";

export type CartItem = {
  id: string;
  slug: string;
  name: string;
  description?: string;
  image: string;
  unitPrice: number;
  quantity: number;
  stock: number;
  isPreOrder?: boolean;
};

type CartCtx = {
  items: CartItem[];
  count: number;
  subtotal: number;
  add: (p: StoreProduct, qty?: number) => void;
  setQty: (id: string, qty: number) => void;
  remove: (id: string) => void;
  clear: () => void;
};

const KEY = "markethub-cart-v1";
const Ctx = createContext<CartCtx | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const descriptionLookups = useRef(new Set<string>());

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setItems(JSON.parse(raw));
    } catch {}
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {}
  }, [items, loaded]);

  useEffect(() => {
    if (!loaded) return;
    for (const item of items) {
      if (item.description || descriptionLookups.current.has(item.id)) continue;
      descriptionLookups.current.add(item.id);
      void getProductBySlug(item.slug)
        .then((product) => {
          if (!product?.description) return;
          setItems((current) =>
            current.map((entry) =>
              entry.id === item.id && !entry.description
                ? { ...entry, description: product.description }
                : entry,
            ),
          );
        })
        .finally(() => descriptionLookups.current.delete(item.id));
    }
  }, [items, loaded]);

  const add = useCallback((p: StoreProduct, qty = 1) => {
    trackAnalyticsEvent("add_to_cart", { productId: p.id, productSlug: p.slug });
    setItems((cur) => {
      const found = cur.find((i) => i.id === p.id);
      if (found) {
        return cur.map((i) =>
          i.id === p.id
            ? {
                ...i,
                description: p.description,
                isPreOrder: Boolean(p.isPreOrder),
                quantity:
                  p.isPreOrder && p.stock <= 0
                    ? i.quantity + qty
                    : Math.min(i.stock, i.quantity + qty),
              }
            : i,
        );
      }
      return [
        ...cur,
        {
          id: p.id,
          slug: p.slug,
          name: p.name,
          description: p.description,
          image: p.image,
          unitPrice: p.salePrice ?? p.price,
          quantity:
            p.isPreOrder && p.stock <= 0 ? qty : Math.min(p.stock, qty),
          stock: p.stock,
          isPreOrder: Boolean(p.isPreOrder),
        },
      ];
    });
  }, []);

  const setQty = useCallback((id: string, qty: number) => {
    setItems((cur) =>
      cur.map((i) =>
        i.id === id
            ? {
                ...i,
                quantity:
                  i.isPreOrder && i.stock <= 0
                    ? Math.max(1, qty)
                    : Math.max(1, Math.min(i.stock, qty)),
              }
          : i,
      ),
    );
  }, []);
  const remove = useCallback(
    (id: string) => setItems((cur) => cur.filter((i) => i.id !== id)),
    [],
  );
  const clear = useCallback(() => setItems([]), []);

  const value = useMemo<CartCtx>(
    () => ({
      items,
      count: items.reduce((n, i) => n + i.quantity, 0),
      subtotal: items.reduce((n, i) => n + i.unitPrice * i.quantity, 0),
      add,
      setQty,
      remove,
      clear,
    }),
    [items, add, setQty, remove, clear],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCart must be used inside CartProvider");
  return c;
}

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useAuth } from "./auth";
import type { StoreProduct } from "./data";

type WishlistContextValue = {
  products: StoreProduct[];
  count: number;
  loading: boolean;
  loadedUserId: string | null;
  error: string;
  isSaved: (productId: string) => boolean;
  add: (product: StoreProduct) => Promise<void>;
  remove: (productId: string) => Promise<void>;
  refresh: () => Promise<void>;
};

const WishlistContext = createContext<WishlistContextValue | null>(null);

async function responseError(response: Response) {
  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  return data.error ?? "Could not update your wishlist. Please try again.";
}

export function WishlistProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { authFetch, ready, user } = useAuth();
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!user || user.role === "super_admin") {
      setProducts([]);
      setLoadedUserId(null);
      setLoading(false);
      setError("");
      return;
    }

    setLoading(true);
    try {
      const response = await authFetch("/api/wishlist");
      if (!response.ok) throw new Error(await responseError(response));
      const data = (await response.json()) as {
        products: StoreProduct[];
      };
      setProducts(data.products);
      setLoadedUserId(user.id);
      setError("");
    } catch (err) {
      setLoadedUserId(user.id);
      setError(
        err instanceof Error
          ? err.message
          : "Could not load your wishlist. Please try again.",
      );
      throw err;
    } finally {
      setLoading(false);
    }
  }, [authFetch, user]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    if (!user || user.role === "super_admin") {
      setProducts([]);
      setLoadedUserId(null);
      setLoading(false);
      setError("");
      return;
    }

    setLoading(true);
    void authFetch("/api/wishlist")
      .then(async (response) => {
        if (!response.ok) throw new Error(await responseError(response));
        return (await response.json()) as { products: StoreProduct[] };
      })
      .then((data) => {
        if (!active) return;
        setProducts(data.products);
        setLoadedUserId(user.id);
        setError("");
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadedUserId(user.id);
        setError(
          err instanceof Error
            ? err.message
            : "Could not load your wishlist. Please try again.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authFetch, ready, user]);

  const add = useCallback(
    async (product: StoreProduct) => {
      const response = await authFetch("/api/wishlist", {
        method: "POST",
        body: JSON.stringify({ productId: product.id }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      setProducts((current) =>
        current.some((entry) => entry.id === product.id)
          ? current
          : [product, ...current],
      );
      setError("");
    },
    [authFetch],
  );

  const remove = useCallback(
    async (productId: string) => {
      const response = await authFetch(
        `/api/wishlist/${encodeURIComponent(productId)}`,
        { method: "DELETE" },
      );
      if (!response.ok) throw new Error(await responseError(response));
      setProducts((current) =>
        current.filter((product) => product.id !== productId),
      );
      setError("");
    },
    [authFetch],
  );

  const isSaved = useCallback(
    (productId: string) =>
      products.some((product) => product.id === productId),
    [products],
  );

  const value = useMemo<WishlistContextValue>(
    () => ({
      products,
      count: products.length,
      loading,
      loadedUserId,
      error,
      isSaved,
      add,
      remove,
      refresh,
    }),
    [products, loading, loadedUserId, error, isSaved, add, remove, refresh],
  );

  return (
    <WishlistContext.Provider value={value}>
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  const context = useContext(WishlistContext);
  if (!context) {
    throw new Error("useWishlist must be used inside WishlistProvider");
  }
  return context;
}

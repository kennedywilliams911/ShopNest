"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useLoading } from "@/components/global-loader";

export const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export type User = {
  id: string;
  name: string;
  email: string;
  role: "customer" | "super_admin" | "store_admin";
  avatarUrl?: string | null;
  marketingOptIn?: boolean;
};

export type StoreBranding = {
  name: string;
  slug: string;
  logoUrl: string | null;
  description: string;
  contactEmail: string;
  contactPhone: string;
};

type AuthCtx = {
  user: User | null;
  storeBranding: StoreBranding | null;
  setStoreBranding: (branding: StoreBranding | null) => void;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<User>;
  signUp: (name: string, email: string, password: string, marketingOptIn?: boolean) => Promise<User>;
  updateUser: (user: User) => void;
  signOut: () => void;
  /** fetch against the API with the signed session token attached. */
  authFetch: (path: string, init?: RequestInit) => Promise<Response>;
};

const KEY = "markethub-session-v1";
const Ctx = createContext<AuthCtx | null>(null);

async function post(path: string, body: unknown) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(data?.error ?? "Something went wrong. Please try again.");
  return data;
}

export async function requestPasswordReset(email: string) {
  return post("/api/auth/request-reset", { email });
}

export async function resetPassword(token: string, password: string) {
  return post("/api/auth/reset-password", { token, password });
}

// The token lives in localStorage so it survives refreshes. That keeps this a
// plain SPA-style session; an httpOnly cookie would be safer against XSS.
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { startLoading, stopLoading } = useLoading();
  const [session, setSession] = useState<{ user: User; token: string } | null>(
    null,
  );
  const [storeBranding, setStoreBranding] = useState<StoreBranding | null>(
    null,
  );
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setSession(JSON.parse(raw));
    } catch {}
    setReady(true);
  }, []);

  const save = useCallback((s: { user: User; token: string } | null) => {
    setSession(s);
    try {
      if (s) localStorage.setItem(KEY, JSON.stringify(s));
      else localStorage.removeItem(KEY);
    } catch {}
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const data = await post("/api/auth/login", { email, password });
      save({ user: data.user, token: data.token });
      return data.user as User;
    },
    [save],
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string, marketingOptIn = false) => {
      await post("/api/auth/register", { name, email, password, marketingOptIn });
      return signIn(email, password);
    },
    [signIn],
  );

  const signOut = useCallback(() => save(null), [save]);
  const updateUser = useCallback(
    (user: User) => {
      if (session) save({ ...session, user });
    },
    [session, save],
  );

  const authFetch = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers ?? {});

      if (!(init.body instanceof FormData)) {
        headers.set("Content-Type", "application/json");
      }

      if (session?.token) {
        headers.set("Authorization", "Bearer " + session.token);
      }

      startLoading();
      try {
        const res = await fetch(`${API}${path}`, {
          ...init,
          headers,
        });
        if (res.status === 401 && session) save(null);
        return res;
      } finally {
        stopLoading();
      }
    },
    [session, save, startLoading, stopLoading],
  );

  useEffect(() => {
    if (!ready) return;
    if (session?.user.role !== "store_admin") {
      setStoreBranding(null);
      return;
    }

    let active = true;
    void authFetch("/api/seller/dashboard")
      .then(async (response) => {
        if (!response.ok) return null;
        const data = (await response.json().catch(() => null)) as {
          store?: StoreBranding;
        } | null;
        return data?.store ?? null;
      })
      .then((branding) => {
        if (active) setStoreBranding(branding);
      })
      .catch(() => {
        if (active) setStoreBranding(null);
      });

    return () => {
      active = false;
    };
  }, [authFetch, ready, session?.user.id, session?.user.role]);

  const value = useMemo<AuthCtx>(
    () => ({
      user: session?.user ?? null,
      storeBranding,
      setStoreBranding,
      ready,
      signIn,
      signUp,
      updateUser,
      signOut,
      authFetch,
    }),
    [
      session,
      storeBranding,
      ready,
      signIn,
      signUp,
      updateUser,
      signOut,
      authFetch,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth must be used inside AuthProvider");
  return c;
}

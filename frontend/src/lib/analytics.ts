"use client";

import { API } from "@/lib/auth";

const CONSENT_KEY = "shopnest-analytics-consent-v1";
const VISITOR_KEY = "shopnest-analytics-visitor-v1";
const SESSION_KEY = "shopnest-analytics-session-v1";
const AUTH_KEY = "markethub-session-v1";
const CART_REMINDER_KEY = "shopnest-cart-reminder-v1";
let eventQueue: Promise<void> = Promise.resolve();

export type AnalyticsEventType =
  | "page_view"
  | "product_view"
  | "add_to_cart"
  | "checkout_start"
  | "purchase";

const createId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 18)}`;

const storedId = (storage: Storage, key: string) => {
  let id = storage.getItem(key);
  if (!id) {
    id = createId();
    storage.setItem(key, id);
  }
  return id;
};

const safePath = (path: string) =>
  path.replace(/^\/orders\/[^/]+/, "/orders/:reference");

const safeReferrer = () => {
  if (!document.referrer) return undefined;
  try {
    const parsed = new URL(document.referrer);
    return `${parsed.origin}${safePath(parsed.pathname)}`;
  } catch {
    return undefined;
  }
};

export function trackAnalyticsEvent(
  eventType: AnalyticsEventType,
  details: { productId?: string; productSlug?: string; orderId?: string } = {},
) {
  if (typeof window === "undefined" || analyticsConsent.read() !== "granted") {
    return;
  }

  try {
    const url = new URL(window.location.href);
    let token: string | undefined;
    if (eventType === "purchase") {
      try {
        const session = JSON.parse(localStorage.getItem(AUTH_KEY) ?? "null");
        token = typeof session?.token === "string" ? session.token : undefined;
      } catch {
        token = undefined;
      }
    }

    const body = JSON.stringify({
      ...details,
      consent: true,
      eventType,
      visitorId: storedId(localStorage, VISITOR_KEY),
      sessionId: storedId(sessionStorage, SESSION_KEY),
      path: safePath(window.location.pathname),
      source: url.searchParams.get("utm_source") ?? undefined,
      medium: url.searchParams.get("utm_medium") ?? undefined,
      campaign: url.searchParams.get("utm_campaign") ?? undefined,
      referrer: safeReferrer(),
    });
    eventQueue = eventQueue.then(async () => {
      if (analyticsConsent.read() !== "granted") return;
      try {
        const response = await fetch(`${API}/api/analytics/events`, {
          method: "POST",
          keepalive: true,
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body,
        });
        if (!response.ok) console.warn(`[Analytics] Event rejected (${response.status}).`);
      } catch (error) {
        console.warn("[Analytics] Event could not be recorded.", error);
      }
    });
  } catch (error) {
    console.warn("[Analytics] Event could not be prepared.", error);
  }
}

export const analyticsConsent = {
  key: CONSENT_KEY,
  read: () => {
    try {
      return localStorage.getItem(CONSENT_KEY);
    } catch {
      return null;
    }
  },
  save: (granted: boolean) => {
    try {
      localStorage.setItem(CONSENT_KEY, granted ? "granted" : "denied");
    } catch (error) {
      console.warn("[Analytics] Consent choice could not be saved.", error);
      return;
    }
    if (!granted) {
      try {
        localStorage.removeItem(VISITOR_KEY);
        sessionStorage.removeItem(SESSION_KEY);
      } catch (error) {
        console.warn("[Analytics] Analytics identifiers could not be removed.", error);
      }
    }
    window.dispatchEvent(new Event("shopnest-analytics-consent-updated"));
  },
};

export const cartReminderAttribution = {
  save: (id: string) => {
    try {
      sessionStorage.setItem(CART_REMINDER_KEY, id);
    } catch (error) {
      console.warn("[Analytics] Cart reminder attribution could not be saved.", error);
    }
  },
  read: () => {
    try {
      return sessionStorage.getItem(CART_REMINDER_KEY);
    } catch (error) {
      console.warn("[Analytics] Cart reminder attribution could not be read.", error);
      return null;
    }
  },
  clear: () => {
    try {
      sessionStorage.removeItem(CART_REMINDER_KEY);
    } catch (error) {
      console.warn("[Analytics] Cart reminder attribution could not be cleared.", error);
    }
  },
};

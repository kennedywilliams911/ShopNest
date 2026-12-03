"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { analyticsConsent, trackAnalyticsEvent } from "@/lib/analytics";

export function AnalyticsConsent() {
  const pathname = usePathname();
  const [consent, setConsent] = useState<string | null>(null);

  useEffect(() => {
    setConsent(analyticsConsent.read());
    const updateConsent = () => setConsent(analyticsConsent.read());
    window.addEventListener("shopnest-analytics-consent-updated", updateConsent);
    return () => window.removeEventListener("shopnest-analytics-consent-updated", updateConsent);
  }, []);

  useEffect(() => {
    if (consent === "granted") {
      trackAnalyticsEvent("page_view");
      window.dispatchEvent(new Event("shopnest-analytics-consent-ready"));
    }
  }, [consent, pathname]);

  if (consent !== null) return null;

  const choose = (granted: boolean) => {
    analyticsConsent.save(granted);
    setConsent(granted ? "granted" : "denied");
  };

  return (
    <aside
      aria-label="Analytics consent"
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-3xl rounded-2xl bg-white p-4 shadow-xl ring-1 ring-lagoon/15 sm:inset-x-6 sm:bottom-6 sm:flex sm:items-center sm:gap-6 sm:p-5"
    >
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">Help us improve ShopNest</p>
        <p className="mt-1 text-sm leading-5 text-ink/70">
          Allow first-party analytics using random visitor and session IDs.
          Purchase events use an order reference for revenue attribution; names
          and email addresses are not included. You can decline and still shop.
        </p>
      </div>
      <div className="mt-4 flex shrink-0 gap-2 sm:mt-0">
        <button
          type="button"
          onClick={() => choose(false)}
          className="min-h-10 rounded-full border border-lagoon/20 px-4 text-sm font-semibold text-ink hover:bg-mist"
        >
          Decline
        </button>
        <button
          type="button"
          onClick={() => choose(true)}
          className="min-h-10 rounded-full bg-lagoon px-4 text-sm font-semibold text-white hover:bg-lagoon/90"
        >
          Allow analytics
        </button>
      </div>
    </aside>
  );
}

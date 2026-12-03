"use client";

import { useEffect, useRef } from "react";
import {
  analyticsConsent,
  trackAnalyticsEvent,
  type AnalyticsEventType,
} from "@/lib/analytics";

export function AnalyticsEvent({
  eventType,
  productId,
  productSlug,
}: {
  eventType: AnalyticsEventType;
  productId?: string;
  productSlug?: string;
}) {
  const sent = useRef(false);

  useEffect(() => {
    const send = () => {
      if (sent.current || analyticsConsent.read() !== "granted") return;
      sent.current = true;
      trackAnalyticsEvent(eventType, { productId, productSlug });
    };
    const scheduleAfterPageView = () => window.setTimeout(send, 0);
    scheduleAfterPageView();
    window.addEventListener("shopnest-analytics-consent-ready", scheduleAfterPageView);
    return () => {
      window.removeEventListener("shopnest-analytics-consent-ready", scheduleAfterPageView);
    };
  }, [eventType, productId, productSlug]);

  return null;
}

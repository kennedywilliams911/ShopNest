"use client";

import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { API } from "@/lib/auth";

type RatingSummary = {
  count: number;
  average: number;
};

export function ProductRatingSummary({ slug }: { slug: string }) {
  const [summary, setSummary] = useState<RatingSummary | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API}/api/products/${encodeURIComponent(slug)}/reviews`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.error ?? "Could not load product rating.");
        }
        return data as { rating: RatingSummary };
      })
      .then((data) => {
        setSummary(data.rating);
        setError("");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load product rating.",
          );
        }
      });

    return () => controller.abort();
  }, [slug]);

  if (error) {
    return <p role="alert" className="mt-3 text-sm text-zobo">{error}</p>;
  }

  if (!summary) {
    return <p className="mt-3 text-sm text-ink/60">Loading rating…</p>;
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <span
        className="inline-flex items-center gap-0.5"
        aria-label={`${summary.average.toFixed(1)} out of 5 stars`}
      >
        {Array.from({ length: 5 }, (_, index) => (
          <Star
            key={index}
            aria-hidden="true"
            className={`size-4 ${
              index < Math.round(summary.average)
                ? "fill-danfo text-danfo"
                : "text-ink/25"
            }`}
          />
        ))}
      </span>
      <span className="text-sm font-semibold">
        {summary.count
          ? `${summary.average.toFixed(1)} · ${summary.count} ${
              summary.count === 1 ? "rating" : "ratings"
            }`
          : "No ratings yet"}
      </span>
    </div>
  );
}

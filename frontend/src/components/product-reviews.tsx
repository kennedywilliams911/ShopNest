"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import { API, useAuth } from "@/lib/auth";

type ProductReview = {
  id: string;
  name: string;
  rating: number | null;
  title: string | null;
  comment: string | null;
  createdAt: string;
};

type RatingSummary = { count: number; average: number };

function Stars({ rating, label }: { rating: number; label: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={label}>
      {Array.from({ length: 5 }, (_, index) => (
        <Star
          key={index}
          aria-hidden="true"
          className={`size-4 ${index < Math.round(rating) ? "fill-danfo text-danfo" : "text-ink/25"}`}
        />
      ))}
    </span>
  );
}

export function ProductReviews({ slug }: { slug: string }) {
  const { user, authFetch } = useAuth();
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [summary, setSummary] = useState<RatingSummary>({ count: 0, average: 0 });
  const [rating, setRating] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ownReview, setOwnReview] = useState<ProductReview | null>();
  const [reviewCheckError, setReviewCheckError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetch(`${API}/api/products/${encodeURIComponent(slug)}/reviews`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error ?? "Could not load reviews.");
        return data as { reviews: ProductReview[]; rating: RatingSummary };
      })
      .then((data) => {
        setReviews(data.reviews);
        setSummary(data.rating);
        setError("");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Could not load reviews.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [slug]);

  useEffect(() => {
    if (!user) {
      setOwnReview(null);
      setReviewCheckError("");
      return;
    }

    const controller = new AbortController();
    setOwnReview(undefined);
    setReviewCheckError("");
    authFetch(`/api/products/${encodeURIComponent(slug)}/reviews/mine`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error ?? "Could not check your review.");
        return data as { review: ProductReview | null };
      })
      .then((data) => setOwnReview(data.review))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setReviewCheckError(
            cause instanceof Error ? cause.message : "Could not check your review.",
          );
        }
      });
    return () => controller.abort();
  }, [authFetch, slug, user?.id]);

  async function submitRating() {
    if (!rating) {
      setError("Choose a star rating.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await authFetch(
        `/api/products/${encodeURIComponent(slug)}/reviews`,
        {
          method: "POST",
          body: JSON.stringify({ rating }),
        },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error ?? "Could not submit your rating.");
      setSummary(data.rating as RatingSummary);
      setOwnReview(data.review as ProductReview);
      setReviews((current) =>
        current.some((review) => review.id === data.review.id)
          ? current.map((review) => (review.id === data.review.id ? data.review : review))
          : [data.review as ProductReview, ...current].slice(0, 50),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit your rating.");
    } finally {
      setBusy(false);
    }
  }

  async function submitFeedback(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const title = String(formData.get("title") ?? "").trim();
    const comment = String(formData.get("comment") ?? "").trim();
    if (!title && !comment) {
      setError("Add a headline or feedback before submitting.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await authFetch(
        `/api/products/${encodeURIComponent(slug)}/reviews`,
        {
          method: "POST",
          body: JSON.stringify({
            title,
            comment,
          }),
        },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error ?? "Could not submit your review.");
      setReviews((current) =>
        current.some((review) => review.id === data.review.id)
          ? current.map((review) => (review.id === data.review.id ? data.review : review))
          : [data.review as ProductReview, ...current].slice(0, 50),
      );
      setSummary(data.rating as RatingSummary);
      setOwnReview(data.review as ProductReview);
      form.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit your review.");
    } finally {
      setBusy(false);
    }
  }

  const fieldClass =
    "mt-1 w-full rounded-2xl border border-lagoon/20 bg-white px-4 py-3 focus:border-lagoon focus:outline-none";

  return (
    <section className="mt-12 border-t border-lagoon/15 pt-8 sm:mt-16 sm:pt-10" aria-labelledby="reviews-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="reviews-heading" className="font-display text-xl font-bold sm:text-2xl">
            Customer feedback
          </h2>
          <div className="mt-2 flex items-center gap-2">
            <Stars rating={summary.average} label={`${summary.average.toFixed(1)} out of 5 stars`} />
            <span className="text-sm font-semibold">
              {summary.count
                ? `${summary.average.toFixed(1)} · ${summary.count} ${summary.count === 1 ? "rating" : "ratings"}`
                : "No ratings yet"}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="rounded-3xl border border-lagoon/15 bg-white/70 p-5 sm:p-6">
          <h3 className="font-semibold">Share your experience</h3>
          {user ? reviewCheckError ? (
            <p role="alert" className="mt-4 text-sm text-zobo">{reviewCheckError}</p>
          ) : ownReview === undefined ? (
            <p className="mt-4 text-sm text-ink/60">Checking your review…</p>
          ) : (
            <div className="mt-4 space-y-5">
              <fieldset className="border-b border-lagoon/15 pb-5">
                <legend className="text-sm font-medium">Rate this product</legend>
                <div className="mt-2 flex gap-1">
                  {Array.from({ length: 5 }, (_, index) => {
                    const value = index + 1;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-label={`${value} ${value === 1 ? "star" : "stars"}`}
                        aria-pressed={(rating || ownReview?.rating || 0) === value}
                        onClick={() => setRating(value)}
                        className="rounded-md p-1 text-danfo focus-visible:outline focus-visible:outline-2 focus-visible:outline-lagoon"
                      >
                        <Star
                          aria-hidden="true"
                          className={`size-7 ${value <= (rating || ownReview?.rating || 0) ? "fill-danfo" : "text-ink/25"}`}
                        />
                      </button>
                    );
                  })}
                </div>
                {ownReview?.rating && (
                  <p className="mt-1 text-xs text-ink/55">Your rating: {ownReview.rating} out of 5</p>
                )}
                <button
                  type="button"
                  onClick={submitRating}
                  disabled={busy}
                  className="mt-3 min-h-10 rounded-full border border-lagoon/25 px-5 py-2 text-sm font-semibold text-lagoon hover:bg-lagoon/5 disabled:cursor-wait disabled:opacity-60"
                >
                  {busy ? "Saving…" : ownReview?.rating ? "Update rating" : "Submit rating"}
                </button>
              </fieldset>
              <form onSubmit={submitFeedback} className="space-y-4">
                <h4 className="text-sm font-medium">Share feedback</h4>
                <label className="block text-sm font-medium">
                  Headline <span className="font-normal text-ink/55">(optional)</span>
                  <input
                    name="title"
                    maxLength={120}
                    defaultValue={ownReview?.title ?? ""}
                    className={fieldClass}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Your feedback <span className="font-normal text-ink/55">(optional)</span>
                  <textarea
                    name="comment"
                    rows={4}
                    maxLength={2000}
                    defaultValue={ownReview?.comment ?? ""}
                    className={fieldClass}
                    placeholder="What did you think of this product?"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-11 rounded-full bg-danfo px-6 py-3 font-semibold text-ink hover:bg-danfo-600 disabled:cursor-wait disabled:opacity-60"
                >
                  {busy ? "Saving…" : ownReview?.title || ownReview?.comment ? "Update feedback" : "Submit feedback"}
                </button>
              </form>
              {error && <p role="alert" className="text-sm font-medium text-zobo">{error}</p>}
            </div>
          ) : (
            <p className="mt-3 text-sm leading-relaxed text-ink/70">
              <Link
                href={`/login?next=${encodeURIComponent(`/products/${slug}`)}`}
                className="font-semibold text-lagoon underline underline-offset-2"
              >
                Sign in
              </Link>{" "}
              to rate this product or share feedback.
            </p>
          )}
        </div>

        <div>
          <h3 className="font-semibold">What customers are saying</h3>
          {loading ? (
            <p className="mt-4 text-sm text-ink/60">Loading feedback…</p>
          ) : error && reviews.length === 0 ? (
            <p role="alert" className="mt-4 text-sm text-zobo">{error}</p>
          ) : reviews.length === 0 ? (
            <p className="mt-4 text-sm text-ink/60">Be the first to share feedback on this product.</p>
          ) : (
            <ul className="mt-3 divide-y divide-lagoon/15">
              {reviews.map((review) => (
                <li key={review.id} className="py-4 first:pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{review.name}</p>
                    <time className="text-xs text-ink/55" dateTime={review.createdAt}>
                      {new Date(review.createdAt).toLocaleDateString()}
                    </time>
                  </div>
                  {review.rating !== null && (
                    <div className="mt-1"><Stars rating={review.rating} label={`${review.rating} out of 5 stars`} /></div>
                  )}
                  {review.title && <h4 className="mt-2 font-semibold">{review.title}</h4>}
                  {review.comment && <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink/75">{review.comment}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

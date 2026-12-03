"use client";

import { useState } from "react";
import { Heart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { useWishlist } from "@/lib/wishlist";
import type { StoreProduct } from "@/lib/data";

export function WishlistButton({
  product,
  compact = false,
}: {
  product: StoreProduct;
  compact?: boolean;
}) {
  const { user, ready } = useAuth();
  const { add, isSaved, loading, remove } = useWishlist();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saved = isSaved(product.id);

  if (user?.role === "super_admin") return null;

  async function toggle() {
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (saved) await remove(product.id);
      else await add(product);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update your wishlist. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={
          user
            ? saved
              ? `Remove ${product.name} from wishlist`
              : `Add ${product.name} to wishlist`
            : `Sign in to save ${product.name} to wishlist`
        }
        aria-pressed={user ? saved : undefined}
        disabled={!ready || loading || busy}
        onClick={toggle}
        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-lagoon/20 bg-white font-semibold text-lagoon shadow-sm transition hover:bg-lagoon/5 disabled:cursor-wait disabled:opacity-60 ${
          compact ? "size-11 p-0" : "px-5 py-2.5"
        }`}
      >
        <Heart
          aria-hidden
          className={`h-5 w-5 ${saved ? "fill-zobo text-zobo" : ""}`}
        />
        {!compact && (
          <span>
            {saved ? "Saved to wishlist" : "Add to wishlist"}
          </span>
        )}
      </button>
      {error && (
        <span
          role="alert"
          className="absolute right-0 top-full z-20 mt-1 w-max max-w-56 rounded-lg bg-white px-2 py-1 text-xs text-zobo shadow-lg"
        >
          {error}
        </span>
      )}
    </div>
  );
}

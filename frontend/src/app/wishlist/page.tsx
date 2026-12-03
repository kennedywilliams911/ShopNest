"use client";

import Link from "next/link";
import { useState } from "react";
import { AddToCartButton } from "@/components/add-to-cart-button";
import { WishlistButton } from "@/components/wishlist-button";
import { useAuth } from "@/lib/auth";
import { productImageUrl } from "@/lib/data";
import { naira } from "@/lib/format";
import { useWishlist } from "@/lib/wishlist";

export default function WishlistPage() {
  const { ready, user } = useAuth();
  const { products, loadedUserId, error, refresh } = useWishlist();
  const [retryError, setRetryError] = useState("");

  async function retryLoading() {
    setRetryError("");
    try {
      await refresh();
    } catch (err) {
      setRetryError(
        err instanceof Error
          ? err.message
          : "Could not load your wishlist. Please try again.",
      );
    }
  }

  if (user?.role === "super_admin") {
    return (
      <main className="container-shell py-10 sm:py-16">
        <div className="rounded-panel bg-mist p-6 text-center sm:p-12">
          <h1 className="font-display text-2xl font-bold sm:text-3xl">
            Wishlist unavailable
          </h1>
          <p className="mt-3 text-ink/70">
            Shopping features are not available for administrator accounts.
          </p>
          <Link
            href="/admin"
            className="mt-6 inline-flex min-h-12 items-center justify-center rounded-full bg-lagoon px-6 py-3 font-semibold text-white hover:bg-lagoon-700"
          >
            Go to admin
          </Link>
        </div>
      </main>
    );
  }

  if (!ready || (user && loadedUserId !== user.id)) {
    return (
      <main className="container-shell py-10 sm:py-16" aria-busy="true">
        <p className="text-center text-ink/65">Loading your wishlist...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="container-shell py-10 sm:py-16">
        <div className="rounded-panel bg-mist p-6 text-center sm:p-12">
          <h1 className="font-display text-2xl font-bold sm:text-3xl">
            Sign in to view your wishlist
          </h1>
          <p className="mt-3 text-ink/70">
            Save products you like and come back to them anytime.
          </p>
          <Link
            href="/login?next=%2Fwishlist"
            className="mt-6 inline-flex min-h-12 items-center justify-center rounded-full bg-lagoon px-6 py-3 font-semibold text-white hover:bg-lagoon-700"
          >
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  if (error && products.length === 0) {
    return (
      <main className="container-shell py-10 sm:py-16">
        <div className="rounded-panel bg-mist p-6 text-center sm:p-12">
          <h1 className="font-display text-2xl font-bold sm:text-3xl">
            Could not load wishlist
          </h1>
          <p role="alert" className="mt-3 text-zobo">
            {retryError || error}
          </p>
          <button
            type="button"
            onClick={() => void retryLoading()}
            className="mt-6 inline-flex min-h-12 items-center justify-center rounded-full bg-lagoon px-6 py-3 font-semibold text-white hover:bg-lagoon-700"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  if (products.length === 0) {
    return (
      <main className="container-shell py-10 sm:py-16">
        <div className="rounded-panel bg-mist p-6 text-center sm:p-12">
          <h1 className="font-display text-2xl font-bold sm:text-3xl">
            Your wishlist is empty
          </h1>
          <p className="mt-3 text-ink/70">
            Save products you like and they will be waiting here.
          </p>
          <Link
            href="/products"
            className="mt-6 inline-flex min-h-12 items-center justify-center rounded-full bg-danfo px-6 py-3 font-semibold text-ink hover:bg-danfo-600"
          >
            Start shopping
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="container-shell py-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">
          Your wishlist
        </h1>
        <p className="text-sm text-ink/60">
          {products.length} {products.length === 1 ? "item" : "items"}
        </p>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-zobo">
          {error}
        </p>
      )}
      <ul className="mt-5 divide-y divide-lagoon/15">
        {products.map((product) => (
          <li
            key={product.id}
            className="flex min-w-0 flex-wrap items-center gap-3 py-4 sm:flex-nowrap sm:gap-5 sm:py-5"
          >
            <Link
              href={`/products/${product.slug}`}
              className="size-20 shrink-0 overflow-hidden rounded-xl bg-mist sm:size-24 sm:rounded-2xl"
            >
              <img
                src={productImageUrl(product.image)}
                alt={product.name}
                className="size-full object-cover"
              />
            </Link>
            <div className="min-w-0 flex-1">
              <Link
                href={`/products/${product.slug}`}
                className="break-words font-semibold hover:text-lagoon"
              >
                {product.name}
              </Link>
              <p className="mt-1 font-bold">
                {naira(product.salePrice ?? product.price)}
              </p>
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <AddToCartButton product={product} />
              <WishlistButton product={product} compact />
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}

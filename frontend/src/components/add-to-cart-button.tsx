"use client";

import { useState } from "react";
import { useCart } from "@/lib/cart";
import type { StoreProduct } from "@/lib/data";

export function AddToCartButton({ product, large = false }: { product: StoreProduct; large?: boolean }) {
  const { add } = useCart();
  const [added, setAdded] = useState(false);
  const out = product.stock <= 0 && !product.isPreOrder;

  return (
    <button
      type="button"
      disabled={out || added}
      onClick={() => {
        add(product);
        setAdded(true);
      }}
      className={`min-h-11 w-full shrink-0 whitespace-nowrap rounded-full font-semibold transition disabled:cursor-not-allowed sm:w-auto ${
        out
          ? "bg-mist text-ink/50"
          : added
            ? "bg-lagoon text-white"
            : "bg-danfo text-ink hover:bg-danfo-600"
      } ${large ? "px-7 py-3.5 text-base" : "px-4 py-2 text-sm"}`}
    >
      <span aria-live="polite">
        {out
          ? "Out of stock"
          : added
            ? "Added to cart"
            : product.isPreOrder
              ? "Pre-Order"
              : "Add to cart"}
      </span>
    </button>
  );
}

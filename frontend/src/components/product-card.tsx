"use client";

import Link from "next/link";
import Image from "next/image";
import { Pause, Play, Star } from "lucide-react";
import { useImageSlideshow } from "@/hooks/use-image-slideshow";
import { productImageUrl, type StoreProduct } from "@/lib/data";
import { formatDateOnly, naira } from "@/lib/format";
import { AddToCartButton } from "./add-to-cart-button";
import { WishlistButton } from "./wishlist-button";

export function ProductCard({ product, imageSrc = product.image, big = false }: { product: StoreProduct; imageSrc?: string; big?: boolean }) {
  const price = product.salePrice ?? product.price;
  const off = product.salePrice ? Math.round(((product.price - product.salePrice) / product.price) * 100) : 0;
  const productSummary = product.shortDescription;
  const slides = Array.from(new Set([imageSrc, ...(product.images ?? [])].filter(Boolean)));
  const { activeIndex, isPlaying, setIsPlaying } = useImageSlideshow(slides.length);

  return (
    <article className={`group relative flex flex-col ${big ? "h-full" : ""}`}>
      <div className="absolute right-3 top-3 z-10">
        <WishlistButton product={product} compact />
      </div>
      <div className="relative">
        <Link href={`/products/${product.slug}`} className={`relative block overflow-hidden bg-mist ${big ? "min-h-[240px] flex-1 rounded-[19px] sm:min-h-[320px] sm:rounded-[36px]" : "aspect-[4/3] rounded-[18px] sm:rounded-[22px]"}`}>
          <Image
            src={productImageUrl(slides[activeIndex] ?? imageSrc)}
            alt={product.name}
            fill
            priority={big}
            sizes={
              big
                ? "(max-width: 1024px) 100vw, 40vw"
                : "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            }
            className="object-cover transition duration-500 group-hover:scale-[1.03]"
          />
          {product.isPreOrder && (
            <span className="absolute left-3 top-3 rounded-full bg-lagoon px-3 py-1 text-sm font-bold text-white">
              Pre-Order
            </span>
          )}
          {off > 0 && (
            <span
              className={`absolute left-3 rounded-full bg-zobo px-3 py-1 text-sm font-bold text-white ${
                product.isPreOrder ? "top-12" : "top-3"
              }`}
            >
              {off}% off
            </span>
          )}
        </Link>
        {slides.length > 1 && (
          <button
            type="button"
            onClick={() => setIsPlaying((playing) => !playing)}
            aria-label={isPlaying ? "Pause product image slideshow" : "Play product image slideshow"}
            aria-pressed={!isPlaying}
            className="absolute bottom-3 right-3 z-10 grid size-9 place-items-center rounded-full bg-ink/70 text-white hover:bg-ink"
          >
            {isPlaying ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          </button>
        )}
      </div>
      <div className="mt-3 flex min-w-0 flex-col items-stretch justify-between gap-3 px-1 sm:flex-row sm:items-start">

        <div className="min-w-0 flex-1">
          <Link href={`/products/${product.slug}`} className={`block break-words font-semibold leading-snug text-left hover:text-lagoon ${big ? "font-display text-lg sm:text-xl" : "text-sm sm:text-base"}`}>
            {product.name}
          </Link>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink/65 sm:text-sm">
            {productSummary}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex items-center gap-0.5"
              aria-label={`${(product.rating?.average ?? 0).toFixed(1)} out of 5 stars`}
            >
              {Array.from({ length: 5 }, (_, index) => (
                <Star
                  key={index}
                  aria-hidden="true"
                  className={`size-3.5 ${
                    index < Math.round(product.rating?.average ?? 0)
                      ? "fill-danfo text-danfo"
                      : "text-ink/25"
                  }`}
                />
              ))}
            </span>
            <span className="text-xs font-medium text-ink/65">
              {product.rating?.count
                ? `${(product.rating.average).toFixed(1)} · ${product.rating.count}`
                : "No ratings yet"}
            </span>
          </div>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-base font-bold sm:text-lg">{naira(price)}</span>
            {product.salePrice && <span className="text-sm text-ink/50 line-through">{naira(product.price)}</span>}
          </p>
          {!!product.sizes?.length && (
            <ul aria-label="Available sizes or options" className="mt-2 flex flex-wrap gap-1.5">
              {product.sizes.map((size) => (
                <li
                  key={size}
                  className="rounded-full bg-mist px-2.5 py-1 text-[11px] font-semibold text-ink/75"
                >
                  {size}
                </li>
              ))}
            </ul>
          )}
          {!!product.colors?.length && (
            <ul aria-label="Available colors" className="mt-2 flex flex-wrap gap-1.5">
              {product.colors.map((color) => (
                <li
                  key={color}
                  className="rounded-full border border-lagoon/20 px-2.5 py-1 text-[11px] font-semibold text-ink/75"
                >
                  {color}
                </li>
              ))}
            </ul>
          )}
          {product.isPreOrder && product.preOrderAvailableAt && (
            <p className="mt-1 text-xs font-medium text-lagoon">
              Expected availability: {formatDateOnly(product.preOrderAvailableAt)}
            </p>
          )}
        </div>
        <div className="w-full sm:w-auto sm:shrink-0"><AddToCartButton product={product} /></div>
      </div>
    </article>
  );
}

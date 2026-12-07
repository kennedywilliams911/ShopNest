import Link from "next/link";
import { notFound } from "next/navigation";
import { getCategories, getProductBySlug, getProductsByCategory } from "@/lib/api";
import { formatDateOnly, naira } from "@/lib/format";
import { AddToCartButton } from "@/components/add-to-cart-button";
import { ProductCard } from "@/components/product-card";
import { ProductImageGallery } from "@/components/product-image-gallery";
import { WishlistButton } from "@/components/wishlist-button";
import { AnalyticsEvent } from "@/components/analytics-event";
import { ProductReviews } from "@/components/product-reviews";
import { ProductRatingSummary } from "@/components/product-rating-summary";

export default async function ProductDetailPage({ params }: { params: { slug: string } }) {
  const product = await getProductBySlug(params.slug);
  if (!product) notFound();

  const [categories, sameCategory] = await Promise.all([getCategories(), getProductsByCategory(product.category)]);
  const category = categories.find((c) => c.slug === product.category);
  const related = sameCategory.filter((p) => p.slug !== product.slug).slice(0, 3);
  const price = product.salePrice ?? product.price;
  const off = product.salePrice ? Math.round(((product.price - product.salePrice) / product.price) * 100) : 0;
  const low = product.stock > 0 && product.stock <= 10;
  const description =
    product.description?.trim() || product.shortDescription?.trim() || "No description provided yet.";

  return (
    <main className="container-shell py-6 sm:py-10">
      <AnalyticsEvent eventType="product_view" productId={product.id} productSlug={product.slug} />
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink/70 sm:text-sm">
        <Link href="/products" className="hover:text-lagoon">Shop</Link>
        {category && <><span aria-hidden>/</span><Link href={`/category/${category.slug}`} className="hover:text-lagoon">{category.name}</Link></>}
      </nav>

      <div className="mt-5 grid items-start gap-6 sm:mt-7 sm:gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(20rem,0.85fr)]">
        <div className="gradient-poster rounded-[26px] p-1.5 sm:rounded-[40px] sm:p-2">
          <ProductImageGallery
            image={product.image}
            images={product.images}
            name={product.name}
          />
        </div>

        <div className="min-w-0 lg:py-5">
          <h1 className="break-words font-display text-2xl font-bold leading-tight sm:text-3xl lg:text-4xl">{product.name}</h1>
          <p className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 sm:mt-5">
            <span className="text-3xl font-bold sm:text-4xl">{naira(price)}</span>
            {product.salePrice && (
              <>
                <span className="text-lg text-ink/50 line-through">{naira(product.price)}</span>
                <span className="rounded-full bg-zobo px-3 py-1 text-sm font-bold text-white">{off}% off</span>
              </>
            )}
          </p>
          <section aria-labelledby="product-summary-heading" className="mt-5 max-w-prose sm:mt-6">
            <h2 id="product-summary-heading" className="text-sm font-semibold uppercase tracking-wide text-ink/60">
              Short product summary
            </h2>
            <p className="mt-2 break-words text-base leading-relaxed text-ink/80 sm:text-lg">
              {product.shortDescription}
            </p>
          </section>
          <section aria-labelledby="product-description-heading" className="mt-5 max-w-prose sm:mt-6">
            <h2 id="product-description-heading" className="text-sm font-semibold uppercase tracking-wide text-ink/60">
              Description
            </h2>
            <p className="mt-2 whitespace-pre-line break-words text-base leading-relaxed text-ink/80 sm:text-lg">
              {description}
            </p>
          </section>
          <ProductRatingSummary slug={product.slug} />

          {product.sizes && product.sizes.length > 0 && (
            <div className="mt-5">
              <h2 className="text-sm font-semibold">Available sizes</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {product.sizes.map((size) => (
                  <li
                    key={size}
                    className="rounded-full border border-lagoon/20 px-3 py-1 text-sm font-medium"
                  >
                    {size}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {product.colors && product.colors.length > 0 && (
            <div className="mt-5">
              <h2 className="text-sm font-semibold">Available colors</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {product.colors.map((color) => (
                  <li
                    key={color}
                    className="rounded-full border border-lagoon/20 px-3 py-1 text-sm font-medium"
                  >
                    {color}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-6 flex flex-col items-stretch gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
            <AddToCartButton product={product} large />
            <WishlistButton product={product} />
            <Link href="/cart" className="inline-flex min-h-12 w-full items-center justify-center rounded-full border border-lagoon/30 px-6 py-3.5 text-center font-semibold text-lagoon hover:bg-lagoon/10 sm:w-auto">View cart</Link>
          </div>

          <p className={`mt-6 text-sm font-medium ${product.stock <= 0 && !product.isPreOrder ? "text-zobo" : low ? "text-zobo" : "text-lagoon"}`}>
            {product.isPreOrder
              ? `Available for pre-order${product.stock > 0 ? ` · ${product.stock} in stock` : ""}`
              : product.stock <= 0
                ? "Out of stock"
                : low
                  ? `Only ${product.stock} left`
                  : `${product.stock} in stock`}
          </p>
          {product.isPreOrder && product.preOrderAvailableAt && (
            <p className="mt-2 text-sm font-semibold text-lagoon">
              Expected availability: {formatDateOnly(product.preOrderAvailableAt)}
            </p>
          )}
        </div>
      </div>

      <ProductReviews slug={product.slug} />

      {related.length > 0 && (
        <section className="mt-12 sm:mt-20">
          <h2 className="font-display text-xl font-bold sm:text-2xl">More in {category?.name ?? "this category"}</h2>
          <div className="mt-5 grid gap-x-4 gap-y-8 sm:mt-6 sm:grid-cols-2 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-3">
            {related.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>
      )}
    </main>
  );
}

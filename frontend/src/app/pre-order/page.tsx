import Link from "next/link";
import { getPreOrderProducts } from "@/lib/api";
import { ProductCard } from "@/components/product-card";

export default async function PreOrderPage() {
  const products = await getPreOrderProducts();

  return (
    <main className="container-shell pb-12 pt-10 sm:pb-16">
      <Link
        href="/"
        className="text-sm font-semibold text-lagoon underline-offset-4 hover:underline"
      >
        Back to home
      </Link>
      <div className="mt-5">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-lagoon">
          Reserve yours
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold sm:text-4xl">
          Pre-order
        </h1>
        <p className="mt-2 max-w-2xl text-ink/70">
          Shop upcoming items and place your order before they’re in stock.
        </p>
      </div>

      {products.length ? (
        <div className="mt-8 grid gap-x-4 gap-y-8 sm:grid-cols-2 sm:gap-x-6 sm:gap-y-10 xl:grid-cols-4">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      ) : (
        <div className="mt-8 rounded-panel bg-mist p-6 text-center sm:p-10">
          <p className="font-display text-xl font-bold">
            No pre-order items yet
          </p>
          <p className="mt-2 text-ink/70">
            Check back soon for items available to reserve.
          </p>
          <Link
            href="/products"
            className="mt-5 inline-flex min-h-12 items-center justify-center rounded-full bg-lagoon px-5 py-2.5 font-semibold text-white"
          >
            Browse all products
          </Link>
        </div>
      )}
    </main>
  );
}

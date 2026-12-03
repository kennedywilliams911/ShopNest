import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getStoreBySlug } from "@/lib/api";
import { productImageUrl, type StoreCategory } from "@/lib/data";
import { CategoryShowcase } from "@/components/category-showcase";
import { ProductCard } from "@/components/product-card";

export default async function StorePage({
  params,
}: {
  params: { slug: string };
}) {
  const result = await getStoreBySlug(params.slug);
  if (!result) notFound();
  const categories: StoreCategory[] = result.categories.length
    ? result.categories
    : Array.from(
        new Set(result.products.map((product) => product.category)),
      ).map((slug) => {
        const name = slug
          .split("-")
          .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
          .join(" ");
        return {
          id: slug,
          name,
          slug,
          description: `Explore ${name.toLowerCase()} from ${result.store.name}.`,
        };
      });
  const featuredProducts = result.products.filter(
    (product) => product.featured,
  );
  const picks = (
    featuredProducts.length ? featuredProducts : result.products
  ).slice(0, 3);
  const [lead, ...rest] = picks;
  const deals = result.products.filter(
    (product) => product.salePrice != null && product.salePrice < product.price,
  );

  return (
    <main className="pb-16">
      <section className="container-shell pt-8">
        <Link
          href="/products"
          className="text-sm font-semibold text-lagoon hover:underline"
        >
          ← Shop all products
        </Link>
        <header className="mt-6 rounded-panel bg-mist p-6 sm:p-10">
          <div className="flex flex-wrap items-center gap-5">
            {result.store.logoUrl && (
              <Image
                src={productImageUrl(result.store.logoUrl)}
                alt={`${result.store.name} logo`}
                width={96}
                height={96}
                className="h-20 w-20 rounded-full bg-white object-cover sm:h-24 sm:w-24"
              />
            )}
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-lagoon">
                Independent ShopNest store
              </p>
              <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">
                {result.store.name}
              </h1>
              {result.store.description && (
                <p className="mt-3 max-w-2xl text-ink/70">
                  {result.store.description}
                </p>
              )}
            </div>
          </div>
        </header>
      </section>

      {categories.length > 0 && (
        <CategoryShowcase
          categories={categories}
          products={result.products}
          categoryHref={(category) =>
            `/store/${encodeURIComponent(result.store.slug)}/category/${encodeURIComponent(category.slug)}`
          }
        />
      )}

      {lead && (
        <section className="container-shell py-12 sm:py-20">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-2xl font-bold sm:text-3xl">
              Picked for today
            </h2>
            <Link
              href="#all-store-products"
              className="text-sm font-semibold text-lagoon underline-offset-4 hover:underline sm:text-base"
            >
              See all products
            </Link>
          </div>
          <div className="mt-6 grid gap-x-6 gap-y-8 sm:mt-8 sm:gap-y-10 lg:grid-cols-[1.15fr_1fr_1fr]">
            <div className="lg:row-span-2">
              <ProductCard product={lead} big />
            </div>
            {rest.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {deals.length > 0 && (
        <section className="container-shell py-12 sm:py-16">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-zobo">
                Limited-time promo
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold sm:text-3xl">
                Deals worth grabbing
              </h2>
              <p className="mt-2 max-w-xl text-sm text-ink/70 sm:text-base">
                Current offers from {result.store.name}.
              </p>
            </div>
            <Link
              href="#all-store-products"
              className="text-sm font-semibold text-lagoon underline-offset-4 hover:underline sm:text-base"
            >
              Shop all products
            </Link>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-x-5 gap-y-8 min-[480px]:grid-cols-2 sm:mt-8 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-4">
            {deals.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      <section
        id="all-store-products"
        className="container-shell py-12 sm:py-16"
        aria-labelledby="store-products-title"
      >
        <h2
          id="store-products-title"
          className="font-display text-2xl font-bold sm:text-3xl"
        >
          Shop all from {result.store.name}
        </h2>
        {result.products.length ? (
          categories.map((category) => {
            const products = result.products.filter(
              (product) => product.category === category.slug,
            );
            return (
              <section
                key={category.id}
                id={`store-category-${category.slug}`}
                className="mt-10 scroll-mt-24"
                aria-labelledby={`heading-${category.slug}`}
              >
                <h3
                  id={`heading-${category.slug}`}
                  className="font-display text-xl font-bold sm:text-2xl"
                >
                  {category.name}
                </h3>
                <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {products.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              </section>
            );
          })
        ) : (
          <p className="mt-4 rounded-panel bg-mist p-6 text-ink/70">
            This store has not published any products yet.
          </p>
        )}
      </section>
    </main>
  );
}

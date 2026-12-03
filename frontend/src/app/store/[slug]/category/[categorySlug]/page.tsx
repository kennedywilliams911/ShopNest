import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/product-card";
import { getStoreBySlug } from "@/lib/api";
import { productImageUrl, type StoreCategory } from "@/lib/data";

export default async function StoreCategoryPage({
  params,
}: {
  params: { slug: string; categorySlug: string };
}) {
  const result = await getStoreBySlug(params.slug);
  if (!result) notFound();

  const products = result.products.filter(
    (product) => product.category === params.categorySlug,
  );
  const storedCategory = result.categories.find(
    (category) => category.slug === params.categorySlug,
  );
  const fallbackName = params.categorySlug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
  const category: StoreCategory | null =
    storedCategory ??
    (products.length
      ? {
          id: params.categorySlug,
          name: fallbackName,
          slug: params.categorySlug,
          description: `Products from ${result.store.name}.`,
        }
      : null);

  if (!category) notFound();

  return (
    <main className="container-shell pb-16 pt-8">
      <Link
        href={`/store/${encodeURIComponent(result.store.slug)}`}
        className="text-sm font-semibold text-lagoon hover:underline"
      >
        Back to {result.store.name}
      </Link>

      <header className="mt-6 flex flex-wrap items-center gap-5 rounded-panel bg-mist p-6 sm:p-10">
        {category.imageUrl && (
          <Image
            src={productImageUrl(category.imageUrl)}
            alt=""
            width={120}
            height={120}
            className="h-24 w-24 rounded-2xl object-cover sm:h-28 sm:w-28"
          />
        )}
        <div>
          <p className="text-sm font-semibold uppercase text-lagoon">
            {result.store.name}
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">
            {category.name}
          </h1>
          {category.description && (
            <p className="mt-3 max-w-2xl text-ink/70">{category.description}</p>
          )}
        </div>
      </header>

      {products.length ? (
        <section className="mt-10" aria-labelledby="category-products-title">
          <h2
            id="category-products-title"
            className="font-display text-2xl font-bold"
          >
            {category.name} from {result.store.name}
          </h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      ) : (
        <p className="mt-8 rounded-panel bg-mist p-6 text-ink/70">
          This category does not have any products yet.
        </p>
      )}
    </main>
  );
}

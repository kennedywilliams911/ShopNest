import Link from "next/link";
import { notFound } from "next/navigation";
import { getCategories, getProductsByCategory } from "@/lib/api";
import { ProductCard } from "@/components/product-card";

const categoryProductImages: Record<string, string> = {
  "markethub-x12-smartphone": "/featured-products/iphone-18-pro-max.jpg",
  "vivid-wireless-earbuds": "/featured-products/wireless-earbuds.jpg",
};

export default async function CategoryPage({ params }: { params: { slug: string } }) {
  const categories = await getCategories();
  const category = categories.find((c) => c.slug === params.slug);
  if (!category) notFound();
  const products = await getProductsByCategory(params.slug);

  return (
    <main className="container-shell pt-4 sm:pt-6">
      <section className="gradient-poster rounded-[28px] px-5 py-10 text-white sm:rounded-[40px] sm:px-12 sm:py-20">
        <h1 className="font-display text-3xl font-black leading-tight sm:text-6xl">{category.name}</h1>
        <p className="mt-4 max-w-md text-base text-white/90 sm:text-lg">{category.description}</p>
      </section>

      {products.length > 0 ? (
        <div className="mt-8 grid gap-x-4 gap-y-8 sm:mt-12 sm:grid-cols-2 sm:gap-x-6 sm:gap-y-10 xl:grid-cols-4">
          {products.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              imageSrc={categoryProductImages[p.slug] ?? p.image}
            />
          ))}
        </div>
      ) : (
        <div className="mt-8 rounded-panel bg-mist p-6 text-center sm:mt-12 sm:p-10">
          <p className="font-display text-xl font-bold">No products here yet</p>
          <Link href="/products" className="mt-5 inline-flex min-h-12 items-center justify-center rounded-full bg-lagoon px-5 py-2.5 font-semibold text-white">Browse all products</Link>
        </div>
      )}
    </main>
  );
}

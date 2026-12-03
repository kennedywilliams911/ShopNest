import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import {
  productImageUrl,
  type StoreCategory,
  type StoreProduct,
} from "@/lib/data";

const categoryPhotos: Record<string, string> = {
  "phones-and-tablets": "/category-images/phones-and-tablets.jpg",
  electronics: "/category-images/electronics.jpg",
  fashion: "/category-images/fashion.jpg",
  groceries: "/category-images/groceries.jpg",
  cosmetics: "/catalog/products/overnight-repair-face-mask.jpg",
  drinks: "/catalog/products/don-julio-tequila.jpg",
  furniture:
    "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=900&q=82",
  vehicles:
    "https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?auto=format&fit=crop&w=900&q=82",
  property:
    "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=900&q=82",
};

function photoFor(category: StoreCategory, products: StoreProduct[]) {
  if (category.imageUrl) return productImageUrl(category.imageUrl);
  const categoryPhoto = categoryPhotos[category.slug];
  if (categoryPhoto) return categoryPhoto;

  const mine = products.filter((p) => p.category === category.slug && p.image);
  return (mine.find((p) => p.featured) ?? mine[0])?.image ?? null;
}

export function CategoryShowcase({
  categories,
  products,
  categoryHref,
}: {
  categories: StoreCategory[];
  products: StoreProduct[];
  categoryHref?: (category: StoreCategory) => string;
}) {
  const tiles = categories;
  const bento = tiles.length === 4;

  return (
    <section
      className="container-shell py-12 sm:py-20"
      aria-labelledby="categories-h"
    >
      <h2
        id="categories-h"
        className="font-display text-2xl font-bold sm:text-3xl"
      >
        Shop by category
      </h2>

      <div
        className={`mt-8 grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 ${bento ? "lg:grid-cols-4 lg:grid-rows-2" : "lg:grid-cols-3"}`}
      >
        {tiles.map((c, i) => {
          const photo = photoFor(c, products);
          const big = bento && i === 0;
          const wide = bento && i === 1;
          const orphan = tiles.length % 2 === 1 && i === tiles.length - 1;
          return (
            <Link
              key={c.id}
              href={categoryHref ? categoryHref(c) : `/category/${c.slug}`}
              className={`group relative isolate flex items-end overflow-hidden rounded-[32px] bg-lagoon text-white ${orphan ? "min-[420px]:col-span-2 lg:col-span-1" : ""} ${
                big
                  ? "min-h-[250px] sm:min-h-[320px] min-[420px]:col-span-2 lg:row-span-2 lg:min-h-[540px]"
                  : wide
                    ? "min-h-[180px] sm:min-h-[220px] min-[420px]:col-span-2 lg:min-h-[260px]"
                    : "min-h-[180px] sm:min-h-[220px] lg:min-h-[260px]"
              }`}
            >
              {photo ? (
                <Image
                  src={photo}
                  alt=""
                  fill
                  priority={i === 0}
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  className="absolute inset-0 -z-20 h-full w-full object-cover transition duration-700 group-hover:scale-105"
                />
              ) : (
                <div
                  aria-hidden
                  className="gradient-poster absolute inset-0 -z-20"
                />
              )}
              {/* Keeps the label readable on any photo */}
              <div
                aria-hidden
                className="absolute inset-0 -z-10 bg-gradient-to-t from-lagoon-900/85 via-lagoon-900/20 to-transparent"
              />

              <div className="flex w-full min-w-0 items-end justify-between gap-2 p-2.5 sm:gap-3 sm:p-6">
                <div className="min-w-0">
                  <h3
                    className={`break-words font-display font-bold leading-tight ${big ? "text-xl sm:text-3xl" : "text-base sm:text-xl"}`}
                  >
                    {c.name}
                  </h3>
                  <p className="mt-1 hidden line-clamp-2 max-w-xs text-sm text-white/85 sm:block">
                    {c.description}
                  </p>
                </div>
                <span
                  className="glass grid size-8 shrink-0 place-items-center rounded-full transition group-hover:bg-danfo group-hover:text-ink sm:size-11"
                  aria-hidden
                >
                  <ArrowUpRight className="h-4 w-4 sm:h-5 sm:w-5" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

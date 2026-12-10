import Link from "next/link";
import Image from "next/image";
import {
  getCategories,
  getAdvertMedia,
  getHomepageProducts,
  getProducts,
  getStores,
  type PublicStore,
} from "@/lib/api";
import { GradientBackdrop } from "@/components/fx/GradientBackdrop";
import { LiquidLogo } from "@/components/fx/LiquidLogo";
import { CategoryShowcase } from "@/components/category-showcase";
import { ProductCard } from "@/components/product-card";
import { AdvertVideo } from "@/components/advert-video";
import { productImageUrl } from "@/lib/data";

const featuredProductPhotos: Record<string, string> = {
  "markethub-x12-smartphone": "/featured-products/iphone-18-pro-max.jpg",
  "vivid-wireless-earbuds": "/featured-products/wireless-earbuds.jpg",
  "premium-everyday-backpack": "/featured-products/everyday-backpack.jpg",
  "fresh-family-grocery-pack": "/category-images/groceries.jpg",
};

export default async function HomePage() {
  const [categories, products, homepageProducts, stores, adverts] =
    await Promise.all([
      getCategories(),
      getProducts(),
      getHomepageProducts(),
      getStores(),
      getAdvertMedia(),
    ]);
  const storesWithImages = stores.filter(
    (store): store is PublicStore & { logoUrl: string } =>
      store.logoUrl !== null,
  );
  const promoProducts = homepageProducts.filter(
    (product) =>
      product.showInDealsWorthGrabbing &&
      product.salePrice !== undefined &&
      product.salePrice < product.price,
  );
  const picks = homepageProducts.filter(
    (product) => product.showInPickedForToday,
  );
  const [lead, ...rest] = picks;

  return (
    <main>
      {/* Hero: shader gradient + liquid-metal wordmark + liquid-glass buttons */}
      <section className="relative flex min-h-[100svh] items-end overflow-hidden text-white">
        <GradientBackdrop />
        {/* Keeps white text legible on every frame of the animated gradient */}
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-tr from-lagoon-900/85 via-lagoon-900/45 to-transparent"
        />
        <div className="container-shell relative z-10 pb-10 pt-28 max-[380px]:pb-16 sm:pb-20 sm:pt-32">
          <LiquidLogo
            text="ShopNest"
            className="mb-4 w-full max-w-5xl max-[380px]:mb-2 sm:mb-6"
          />
          <h1 className="max-w-[12ch] break-words font-display text-[clamp(2rem,8vw,5rem)] font-bold leading-[0.92] tracking-[-0.07em] text-white">
            Your everyday marketplace, built for Nigeria.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-7 text-white/90 sm:text-lg sm:leading-8">
            Electronics, fashion, cosmetics, drinks and groceries, with secure
            checkout and fast delivery.
          </p>
          <Link
            href="/products"
            className="mt-6 inline-block rounded-full bg-danfo px-6 py-3 text-base font-semibold text-ink transition hover:bg-danfo-600 sm:mt-8"
          >
            Shop now
          </Link>
        </div>
      </section>

      <CategoryShowcase categories={categories} products={products} />

      {storesWithImages.length > 0 && (
        <section
          className="container-shell py-12 sm:py-16"
          aria-labelledby="stores-heading"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2
              id="stores-heading"
              className="font-display text-2xl font-bold sm:text-3xl"
            >
              Explore our stores
            </h2>
            <Link
              href="/products"
              className="text-sm font-semibold text-lagoon underline-offset-4 hover:underline sm:text-base"
            >
              Shop all products
            </Link>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:mt-8 sm:grid-cols-2 lg:grid-cols-3">
            {storesWithImages.map((store) => (
              <Link
                key={store.id}
                href={`/store/${encodeURIComponent(store.slug)}`}
                className="group overflow-hidden rounded-panel bg-mist transition hover:-translate-y-1 hover:shadow-lg"
              >
                <Image
                  src={productImageUrl(store.logoUrl)}
                  alt={`${store.name} storefront`}
                  width={720}
                  height={720}
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  className="aspect-square w-full bg-white object-contain p-4 transition duration-500 group-hover:scale-[1.03]"
                />
                <div className="p-4">
                  <h3 className="font-semibold text-ink group-hover:text-lagoon">
                    {store.name}
                  </h3>
                  {store.description && (
                    <p className="mt-1 line-clamp-3 text-sm text-ink/70">
                      {store.description}
                    </p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="container-shell pt-12 sm:pt-16">
        <Link
          href="/pre-order"
          className="preorder-pulse flex flex-wrap items-center justify-between gap-4 rounded-panel bg-lagoon px-5 py-5 text-white transition hover:bg-lagoon-700 sm:px-7"
        >
          <span>
            <span className="block font-display text-xl font-bold sm:text-2xl">
              Pre-order
            </span>
            <span className="mt-1 block text-sm text-white/80">
              Reserve upcoming items before they’re available.
            </span>
          </span>
          <span className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-lagoon">
            Browse pre-orders
          </span>
        </Link>
      </section>

      {/* Featured: one lead product, the rest in a supporting grid */}
      {lead && (
        <section className="container-shell py-12 sm:py-20">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-2xl font-bold sm:text-3xl">
              Picked for today
            </h2>
            <Link
              href="/products"
              className="text-sm font-semibold text-lagoon underline-offset-4 hover:underline sm:text-base"
            >
              See all products
            </Link>
          </div>
          <div className="mt-6 grid gap-x-6 gap-y-8 sm:mt-8 sm:gap-y-10 lg:grid-cols-3">
            <ProductCard
              product={lead}
              imageSrc={featuredProductPhotos[lead.slug] ?? lead.image}
            />
            {rest.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                imageSrc={featuredProductPhotos[p.slug] ?? p.image}
              />
            ))}
          </div>
        </section>
      )}

      {promoProducts.length > 0 && (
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
                Save on selected favourites while these offers last.
              </p>
            </div>
            <Link
              href="/products"
              className="text-sm font-semibold text-lagoon underline-offset-4 hover:underline sm:text-base"
            >
              Shop all products
            </Link>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-x-5 gap-y-8 min-[480px]:grid-cols-2 sm:mt-8 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-4">
            {promoProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {adverts.length > 0 && (
        <section
          className="container-shell py-12 sm:py-16"
          aria-labelledby="adverts-heading"
        >
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-zobo">
              ShopNest spotlight
            </p>
            <h2
              id="adverts-heading"
              className="mt-2 font-display text-2xl font-bold sm:text-3xl"
            >
              Adverts and Promotions
            </h2>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-5 sm:mt-8 sm:grid-cols-2 lg:grid-cols-3">
            {adverts.map((advert) => (
              <article
                key={advert.id}
                className="overflow-hidden rounded-panel bg-white shadow-sm ring-1 ring-lagoon/10"
              >
                {advert.mediaType === "video" ? (
                  <AdvertVideo
                    src={productImageUrl(advert.url)}
                    title={advert.title}
                  />
                ) : (
                  <Image
                    src={productImageUrl(advert.url)}
                    alt={advert.title || "ShopNest promotion"}
                    width={960}
                    height={640}
                    unoptimized
                    className="aspect-video w-full bg-mist object-cover"
                  />
                )}
                {(advert.title || advert.description) && (
                  <div className="px-4 py-3">
                    {advert.title && (
                      <h3 className="font-semibold text-ink">
                        {advert.title}
                      </h3>
                    )}
                    {advert.mediaType === "video" && advert.description && (
                      <p className="mt-1 text-sm text-ink/70">
                        {advert.description}
                      </p>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Promises, in plain words */}
      <section className="container-shell pb-8">
        <div className="grid gap-px overflow-hidden rounded-panel bg-lagoon/15 md:grid-cols-3">
          {[
            [
              "Fast delivery",
              "Orders ship from sellers near you, and you can follow each one.",
            ],
            [
              "Secure checkout",
              "Pay securely with Paystack, by card or bank transfer.",
            ],
            [
              "Trusted sellers",
              "Every seller is reviewed before their products go live.",
            ],
          ].map(([t, d]) => (
            <div key={t} className="bg-paper p-5 sm:p-7">
              <h3 className="font-display text-lg font-bold text-lagoon">
                {t}
              </h3>
              <p className="mt-2 text-ink/80">{d}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

import {
  fallbackCategories,
  fallbackProducts,
  type StoreCategory,
  type StoreProduct,
} from "./data";

export type PublicStore = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  description: string;
};

export type AdvertMedia = {
  id: string;
  title: string;
  description: string;
  url: string;
  mediaType: "image" | "video";
  createdAt: string;
};

export async function getAdvertMedia(): Promise<AdvertMedia[]> {
  try {
    const payload = await fetchJson<{ adverts: AdvertMedia[] }>(
      "/api/adverts",
      0,
    );
    return payload.adverts ?? [];
  } catch {
    return [];
  }
}

export async function getStores(): Promise<PublicStore[]> {
  try {
    const payload = await fetchJson<{ stores: PublicStore[] }>("/api/stores");
    return payload.stores ?? [];
  } catch {
    return [];
  }
}

async function fetchJson<T>(
  url: string,
  revalidate = 60,
): Promise<T> {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  const response = await fetch(`${baseUrl}${url}`, {
    next: { revalidate },
  });
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export async function getCategories(): Promise<StoreCategory[]> {
  try {
    const payload = await fetchJson<{ categories: StoreCategory[] }>(
      "/api/categories",
      0,
    );
    return payload.categories ?? fallbackCategories;
  } catch {
    return fallbackCategories;
  }
}

export async function getProducts(): Promise<StoreProduct[]> {
  try {
    const payload = await fetchJson<{ products: StoreProduct[] }>(
      "/api/products?limit=100",
    );
    return payload.products ?? fallbackProducts;
  } catch {
    return fallbackProducts;
  }
}

export async function getHomepageProducts(): Promise<StoreProduct[]> {
  try {
    const payload = await fetchJson<{ products: StoreProduct[] }>(
      "/api/products?homepage=true",
      0,
    );
    return payload.products ?? [];
  } catch {
    return fallbackProducts.filter(
      (product) =>
        product.showInPickedForToday || product.showInDealsWorthGrabbing,
    );
  }
}

export async function getPreOrderProducts(): Promise<StoreProduct[]> {
  try {
    const payload = await fetchJson<{ products: StoreProduct[] }>(
      "/api/products?preOrder=true&limit=100",
      0,
    );
    return payload.products ?? [];
  } catch {
    return [];
  }
}

export async function getProductBySlug(
  slug: string,
): Promise<StoreProduct | null> {
  try {
    const payload = await fetchJson<{ product: StoreProduct }>(
      `/api/products/${slug}`,
    );
    return (
      payload.product ??
      fallbackProducts.find((product) => product.slug === slug) ??
      null
    );
  } catch {
    return fallbackProducts.find((product) => product.slug === slug) ?? null;
  }
}

export async function getProductsByCategory(
  slug: string,
): Promise<StoreProduct[]> {
  const products = await getProducts();
  return products.filter((product) => product.category === slug);
}

export async function getStoreBySlug(slug: string): Promise<{
  store: PublicStore;
  categories: StoreCategory[];
  products: StoreProduct[];
} | null> {
  try {
    return await fetchJson<{
      store: PublicStore;
      categories: StoreCategory[];
      products: StoreProduct[];
    }>(`/api/stores/${encodeURIComponent(slug)}`);
  } catch {
    return null;
  }
}

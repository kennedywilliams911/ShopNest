import Link from "next/link";
import { getCategories, getProducts } from "@/lib/api";
import { ProductCard } from "@/components/product-card";

type SP = { q?: string; category?: string; sort?: string };

const SORTS = [
  { id: "featured", label: "Featured" },
  { id: "price-asc", label: "Price: low to high" },
  { id: "price-desc", label: "Price: high to low" },
];

export default async function ProductsPage({ searchParams }: { searchParams: SP }) {
  const [categories, all] = await Promise.all([getCategories(), getProducts()]);
  const q = (searchParams.q ?? "").trim().toLowerCase();
  const cat = searchParams.category ?? "";
  const sort = searchParams.sort ?? "featured";
  const price = (p: (typeof all)[number]) => p.salePrice ?? p.price;

  let products = all.filter(
    (p) => (!cat || p.category === cat) && (!q || `${p.name} ${p.description}`.toLowerCase().includes(q)),
  );
  if (sort === "price-asc") products = [...products].sort((a, b) => price(a) - price(b));
  if (sort === "price-desc") products = [...products].sort((a, b) => price(b) - price(a));
  if (sort === "featured") products = [...products].sort((a, b) => Number(b.featured) - Number(a.featured));

  const href = (patch: Partial<SP>) => {
    const next = { q: searchParams.q, category: searchParams.category, sort: searchParams.sort, ...patch };
    const qs = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]).toString();
    return `/products${qs ? `?${qs}` : ""}`;
  };
  const chip = (on: boolean) =>
    `inline-flex min-h-11 min-w-fit items-center rounded-full px-4 py-2 text-sm font-medium transition ${on ? "bg-lagoon text-white" : "bg-mist text-ink hover:bg-lagoon/15"}`;

  return (
    <main className="container-shell pt-10">
      <h1 className="break-words font-display text-3xl font-bold sm:text-4xl">{q ? `Results for “${searchParams.q}”` : "Shop"}</h1>

      <div id="categories" className="mt-6 flex scroll-mt-28 gap-2 overflow-x-auto pb-2 sm:mt-8 sm:flex-wrap sm:overflow-visible" role="group" aria-label="Filter by category">
        <Link href={href({ category: "" })} className={chip(!cat)}>All</Link>
        {categories.map((c) => (
          <Link key={c.id} href={href({ category: c.slug })} className={chip(cat === c.slug)}>{c.name}</Link>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs sm:gap-2 sm:text-sm" role="group" aria-label="Sort">
        <span className="mr-1 text-ink/70">Sort</span>
        {SORTS.map((s) => (
          <Link key={s.id} href={href({ sort: s.id })} className={`inline-flex min-h-11 items-center rounded-full border px-3 py-1 ${sort === s.id ? "border-lagoon text-lagoon" : "border-transparent text-ink/70 hover:text-lagoon"}`}>{s.label}</Link>
        ))}
        <span className="w-full text-ink/60 sm:ml-auto sm:w-auto">{products.length} {products.length === 1 ? "product" : "products"}</span>
      </div>

      {products.length > 0 ? (
        <div className="mt-6 grid gap-x-4 gap-y-8 sm:mt-8 sm:grid-cols-2 sm:gap-x-6 sm:gap-y-10 xl:grid-cols-4">
          {products.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      ) : (
        <div className="mt-8 rounded-panel bg-mist p-6 text-center sm:mt-10 sm:p-10">
          <p className="font-display text-xl font-bold">Nothing matches that search</p>
          <p className="mt-2 text-ink/70">Try a shorter word, or clear the filters.</p>
          <Link href="/products" className="mt-5 inline-flex min-h-12 items-center justify-center rounded-full bg-lagoon px-5 py-2.5 font-semibold text-white">Clear filters</Link>
        </div>
      )}
    </main>
  );
}

"use client";

import Link from "next/link";
import { ArrowUpRight, Pencil, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { API, useAuth } from "@/lib/auth";
import { productImageUrl } from "@/lib/data";

type SellerStore = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  description: string;
  contactEmail: string;
  contactPhone: string;
};
type Category = {
  id: string;
  name: string;
  slug: string;
  description: string;
  imageUrl?: string | null;
};
type Product = {
  id: string;
  name: string;
  description: string;
  shortDescription: string;
  category: string;
  price: number;
  salePrice?: number;
  stock: number;
  image: string;
  images?: string[];
  sizes?: string[];
};
type SellerOrder = {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  total: number;
  status: string;
  createdAt: string;
  trackingNo: string | null;
  items: { name: string; quantity: number; image: string | null }[];
};
type Overview = {
  store: SellerStore;
  totalProducts: number;
  totalOrders: number;
  totalSales: number;
};
type SellerSection =
  | "dashboard"
  | "products"
  | "orders"
  | "tracking"
  | "delivered";
type ProductDraft = {
  name: string;
  description: string;
  shortDescription: string;
  category: string;
  price: string;
  salePrice: string;
  stock: string;
};

const blankProduct: ProductDraft = {
  name: "",
  description: "",
  shortDescription: "",
  category: "",
  price: "",
  salePrice: "",
  stock: "0",
};
const productSizes = ["XS", "S", "M", "L", "XL", "XXL"];
const money = (value: number) => `₦${value.toLocaleString("en-NG")}`;

async function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Could not read the selected image."));
    reader.onerror = () =>
      reject(new Error("Could not read the selected image."));
    reader.readAsDataURL(file);
  });
}

async function responseData<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      typeof data.error === "string"
        ? data.error
        : `The request failed (${response.status}).`,
    );
  return data as T;
}

export default function SellerDashboard() {
  const { user, ready, authFetch, setStoreBranding } = useAuth();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [storeName, setStoreName] = useState("");
  const [storeDescription, setStoreDescription] = useState("");
  const [storeContactEmail, setStoreContactEmail] = useState("");
  const [storeContactPhone, setStoreContactPhone] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [categoryImageFile, setCategoryImageFile] = useState<File | null>(null);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null,
  );
  const categoryImageInputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<ProductDraft>(blankProduct);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [selectedSizes, setSelectedSizes] = useState<string[]>([]);
  const productImagesInputRef = useRef<HTMLInputElement>(null);
  const productFormRef = useRef<HTMLFormElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tracking, setTracking] = useState<Record<string, string>>({});
  const [section, setSection] = useState<SellerSection>("dashboard");
  const [status, setStatus] = useState<
    "loading" | "ready" | "error" | "forbidden"
  >("loading");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setStatus("loading");
    setError("");
    try {
      const [overviewRes, categoriesRes, productsRes, ordersRes] =
        await Promise.all([
          authFetch("/api/seller/dashboard"),
          authFetch("/api/seller/categories"),
          authFetch("/api/seller/products"),
          authFetch("/api/seller/orders"),
        ]);
      if (
        [overviewRes, categoriesRes, productsRes, ordersRes].some(
          (response) => response.status === 403,
        )
      ) {
        setStatus("forbidden");
        return;
      }
      const [nextOverview, nextCategories, nextProducts, nextOrders] =
        await Promise.all([
          responseData<Overview>(overviewRes),
          responseData<{ categories: Category[] }>(categoriesRes),
          responseData<{ products: Product[] }>(productsRes),
          responseData<{ orders: SellerOrder[] }>(ordersRes),
        ]);
      setOverview(nextOverview);
      setStoreBranding(nextOverview.store);
      setStoreName(nextOverview.store.name);
      setStoreDescription(nextOverview.store.description);
      setStoreContactEmail(nextOverview.store.contactEmail);
      setStoreContactPhone(nextOverview.store.contactPhone);
      setCategories(nextCategories.categories);
      setProducts(nextProducts.products);
      setOrders(nextOrders.orders);
      setStatus("ready");
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load your store.",
      );
      setStatus("error");
    }
  }, [authFetch]);

  useEffect(() => {
    if (ready && user) void load();
  }, [ready, user, load]);

  const saveStore = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let logoUrl = overview?.store.logoUrl ?? null;
      if (logoFile) {
        const upload = await responseData<{ image: string }>(
          await authFetch("/api/seller/uploads", {
            method: "POST",
            body: JSON.stringify({ image: await readImage(logoFile) }),
          }),
        );
        logoUrl = upload.image;
      }
      await responseData(
        await authFetch("/api/seller/store", {
          method: "PUT",
          body: JSON.stringify({
            name: storeName,
            description: storeDescription,
            logoUrl,
            contactEmail: storeContactEmail,
            contactPhone: storeContactPhone,
          }),
        }),
      );
      setLogoFile(null);
      setNotice("Store details saved.");
      await load();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Could not save store details.",
      );
    } finally {
      setBusy(false);
    }
  };

  const addCategory = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const currentCategory = categories.find(
        (category) => category.id === editingCategoryId,
      );
      let imageUrl: string | null = currentCategory?.imageUrl ?? null;
      if (categoryImageFile) {
        const upload = await responseData<{ image: string }>(
          await authFetch("/api/seller/uploads", {
            method: "POST",
            body: JSON.stringify({ image: await readImage(categoryImageFile) }),
          }),
        );
        imageUrl = upload.image;
      }
      await responseData(
        await authFetch(
          editingCategoryId
            ? `/api/seller/categories/${editingCategoryId}`
            : "/api/seller/categories",
          {
            method: editingCategoryId ? "PATCH" : "POST",
            body: JSON.stringify({
              name: categoryName,
              description: categoryDescription,
              imageUrl,
            }),
          },
        ),
      );
      setCategoryName("");
      setCategoryDescription("");
      setCategoryImageFile(null);
      setEditingCategoryId(null);
      if (categoryImageInputRef.current)
        categoryImageInputRef.current.value = "";
      setNotice(
        editingCategoryId ? "Store category updated." : "Store category added.",
      );
      await load();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Could not add category.",
      );
    } finally {
      setBusy(false);
    }
  };

  const editCategory = (category: Category) => {
    setEditingCategoryId(category.id);
    setCategoryName(category.name);
    setCategoryDescription(category.description);
    setCategoryImageFile(null);
    if (categoryImageInputRef.current) categoryImageInputRef.current.value = "";
    setError("");
    setNotice("");
  };

  const cancelCategoryEdit = () => {
    setEditingCategoryId(null);
    setCategoryName("");
    setCategoryDescription("");
    setCategoryImageFile(null);
    if (categoryImageInputRef.current) categoryImageInputRef.current.value = "";
  };

  const deleteCategory = async (category: Category) => {
    if (!window.confirm(`Delete the ${category.name} category?`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await responseData(
        await authFetch(`/api/seller/categories/${category.id}`, {
          method: "DELETE",
        }),
      );
      setNotice("Store category deleted.");
      await load();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Could not delete store category.",
      );
    } finally {
      setBusy(false);
    }
  };

  const saveProduct = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const images = await Promise.all(
        imageFiles.map(async (file) =>
          (
            await responseData<{ image: string }>(
              await authFetch("/api/seller/uploads", {
                method: "POST",
                body: JSON.stringify({ image: await readImage(file) }),
              }),
            )
          ).image,
        ),
      );
      if (!editingId && !images.length)
        throw new Error("Choose at least one product image.");
      const body = {
        ...draft,
        price: Number(draft.price),
        salePrice: draft.salePrice ? Number(draft.salePrice) : null,
        stock: Number(draft.stock),
        sizes: selectedSizes,
        ...(images.length ? { images } : {}),
      };
      await responseData(
        await authFetch(
          editingId
            ? `/api/seller/products/${editingId}`
            : "/api/seller/products",
          {
            method: editingId ? "PATCH" : "POST",
            body: JSON.stringify(body),
          },
        ),
      );
      setDraft(blankProduct);
      setEditingId(null);
      setImageFiles([]);
      setSelectedSizes([]);
      if (productImagesInputRef.current)
        productImagesInputRef.current.value = "";
      setNotice(editingId ? "Product updated." : "Product published.");
      await load();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Could not save product.",
      );
    } finally {
      setBusy(false);
    }
  };

  const editProduct = (product: Product) => {
    setEditingId(product.id);
    setDraft({
      name: product.name,
      description: product.description,
      shortDescription: product.shortDescription,
      category: product.category,
      price: String(product.price),
      salePrice: product.salePrice ? String(product.salePrice) : "",
      stock: String(product.stock),
    });
    setSelectedSizes(product.sizes ?? []);
    setImageFiles([]);
    if (productImagesInputRef.current)
      productImagesInputRef.current.value = "";
    setError("");
    setNotice("");
    requestAnimationFrame(() =>
      productFormRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      }),
    );
  };

  const deleteProduct = async (product: Product) => {
    if (!window.confirm(`Delete ${product.name}?`)) return;
    setBusy(true);
    setError("");
    try {
      await responseData(
        await authFetch(`/api/seller/products/${product.id}`, {
          method: "DELETE",
        }),
      );
      setNotice("Product deleted.");
      await load();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Could not delete product.",
      );
    } finally {
      setBusy(false);
    }
  };

  const updateOrder = async (order: SellerOrder, nextStatus: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await responseData(
        await authFetch(`/api/seller/orders/${order.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            status: nextStatus,
            trackingNo: tracking[order.id] ?? order.trackingNo ?? "",
          }),
        }),
      );
      setNotice(`Order ${order.orderNumber} updated.`);
      await load();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Could not update order.",
      );
    } finally {
      setBusy(false);
    }
  };

  const trackingOrders = orders.filter((order) =>
    ["processing", "shipped"].includes(order.status.toLowerCase()),
  );
  const deliveredOrders = orders.filter(
    (order) => order.status.toLowerCase() === "delivered",
  );
  const navigation: { id: SellerSection; label: string; count?: number }[] = [
    { id: "dashboard", label: "Dashboard" },
    { id: "products", label: "Products", count: products.length },
    { id: "orders", label: "Orders", count: orders.length },
    { id: "tracking", label: "Tracking", count: trackingOrders.length },
    { id: "delivered", label: "Delivered", count: deliveredOrders.length },
  ];

  return (
    <main className="container-shell min-h-[60vh] pb-16 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-lagoon">
            Store owner workspace
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold">
            {overview?.store.name ?? "My store"}
          </h1>
          <p className="mt-2 text-ink/70">
            Manage your storefront, products, categories, and fulfillment.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {overview && user?.role === "store_admin" && (
            <Link
              className="inline-flex items-center gap-2 rounded-full bg-lagoon px-5 py-3 font-semibold text-white transition hover:bg-lagoon-700"
              href={`/store/${overview.store.slug}`}
            >
              View storefront <ArrowUpRight aria-hidden className="h-4 w-4" />
            </Link>
          )}
          {user?.role === "super_admin" ? (
            <Link
              className="rounded-full border border-lagoon/20 px-4 py-2 font-semibold"
              href="/admin"
            >
              Platform admin
            </Link>
          ) : null}
        </div>
      </div>

      {ready && !user && (
        <div className="mt-8 rounded-panel bg-mist p-6">
          <p className="font-semibold">
            Sign in with your store-owner account.
          </p>
          <Link
            href="/login?next=/seller"
            className="mt-3 inline-block rounded-full bg-danfo px-5 py-3 font-semibold"
          >
            Sign in
          </Link>
        </div>
      )}
      {status === "loading" && user && (
        <p className="mt-8 text-ink/70">Loading your store…</p>
      )}
      {status === "forbidden" && (
        <p
          role="alert"
          className="mt-8 rounded-panel bg-zobo/10 p-6 font-semibold text-zobo-700"
        >
          This account does not have store-owner access.
        </p>
      )}
      {status === "error" && (
        <div
          role="alert"
          className="mt-8 rounded-panel bg-zobo/10 p-6 text-zobo-700"
        >
          <p className="font-semibold">Could not load your store.</p>
          <p className="mt-1">
            {error || `Check that the backend is running at ${API}.`}
          </p>
          <button
            onClick={() => void load()}
            className="mt-3 rounded-full border border-zobo/30 px-4 py-2 font-semibold"
            type="button"
          >
            Try again
          </button>
        </div>
      )}

      {status === "ready" && overview && (
        <div className="mt-7 grid min-w-0 gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
          <aside
            className="min-w-0 rounded-panel bg-white p-3 shadow-sm ring-1 ring-lagoon/10 lg:sticky lg:top-24 lg:h-fit lg:p-4"
            aria-label="Store management sections"
          >
            <p className="hidden px-3 py-2 text-xs font-bold uppercase tracking-wider text-ink/50 lg:block">
              Store management
            </p>
            <nav
              className="flex gap-2 overflow-x-auto pb-1 lg:mt-2 lg:grid lg:grid-cols-1 lg:overflow-visible lg:pb-0"
              aria-label="Store dashboard navigation"
            >
              {navigation.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-current={section === item.id ? "page" : undefined}
                  onClick={() => setSection(item.id)}
                  className={`flex shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition sm:text-sm lg:px-3 lg:py-3 ${
                    section === item.id
                      ? "bg-lagoon text-white"
                      : "text-ink/75 hover:bg-lagoon/10 hover:text-lagoon"
                  }`}
                >
                  <span>{item.label}</span>
                  {item.count !== undefined && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${
                        section === item.id ? "bg-white/15" : "bg-mist"
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </aside>

          <div className="min-w-0">
            {section === "dashboard" && (
              <>
                <div className="mt-7 grid gap-4 sm:grid-cols-3">
                  {[
                    ["Sales", money(overview.totalSales)],
                    ["Orders", overview.totalOrders],
                    ["Products", overview.totalProducts],
                  ].map(([label, value]) => (
                    <div
                      className="glass-light rounded-panel p-5 text-ink"
                      key={label}
                    >
                      <p className="text-sm text-ink/70">{label}</p>
                      <p className="mt-2 font-display text-3xl font-bold text-ink">
                        {value}
                      </p>
                    </div>
                  ))}
                </div>
                {error && (
                  <p
                    role="alert"
                    className="mt-5 rounded-xl bg-zobo/10 p-4 text-sm font-semibold text-zobo-700"
                  >
                    {error}
                  </p>
                )}
                {notice && (
                  <p
                    role="status"
                    className="mt-5 rounded-xl bg-lagoon/10 p-4 text-sm font-semibold text-lagoon"
                  >
                    {notice}
                  </p>
                )}

                <section className="mt-8 rounded-panel bg-white p-5 shadow-sm ring-1 ring-lagoon/10 sm:p-7">
                  {error && (
                    <p
                      role="alert"
                      className="mb-4 rounded-xl bg-zobo/10 p-4 text-sm font-semibold text-zobo-700"
                    >
                      {error}
                    </p>
                  )}
                  {notice && (
                    <p
                      role="status"
                      className="mb-4 rounded-xl bg-lagoon/10 p-4 text-sm font-semibold text-lagoon"
                    >
                      {notice}
                    </p>
                  )}
                  <h2 className="font-display text-xl font-bold">
                    Store profile
                  </h2>
                  <form
                    onSubmit={saveStore}
                    className="mt-5 grid gap-4 md:grid-cols-2"
                  >
                    <label className="text-sm font-semibold">
                      Store name
                      <input
                        required
                        maxLength={100}
                        value={storeName}
                        onChange={(event) => setStoreName(event.target.value)}
                        className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                    </label>
                    <label className="text-sm font-semibold">
                      Store logo
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(event) =>
                          setLogoFile(event.target.files?.[0] ?? null)
                        }
                        className="mt-2 block w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                      <span className="mt-1 block font-normal text-ink/60">
                        JPEG, PNG, or WebP; up to 20 MB.
                      </span>
                    </label>
                    <label className="text-sm font-semibold md:col-span-2">
                      Description
                      <textarea
                        rows={3}
                        maxLength={500}
                        value={storeDescription}
                        onChange={(event) =>
                          setStoreDescription(event.target.value)
                        }
                        className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                    </label>
                    <label className="text-sm font-semibold">
                      Contact email
                      <input
                        type="email"
                        maxLength={254}
                        value={storeContactEmail}
                        onChange={(event) =>
                          setStoreContactEmail(event.target.value)
                        }
                        className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                    </label>
                    <label className="text-sm font-semibold">
                      Contact phone
                      <input
                        type="tel"
                        maxLength={40}
                        value={storeContactPhone}
                        onChange={(event) =>
                          setStoreContactPhone(event.target.value)
                        }
                        className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                    </label>
                    <button
                      disabled={busy}
                      className="w-fit rounded-full bg-lagoon px-5 py-3 font-semibold text-white disabled:opacity-60"
                    >
                      Save store profile
                    </button>
                  </form>
                  {overview.store.logoUrl && (
                    <img
                      src={productImageUrl(overview.store.logoUrl)}
                      alt={`${overview.store.name} logo`}
                      className="mt-4 h-16 w-16 rounded-full border border-lagoon/10 object-cover"
                    />
                  )}
                  <p className="mt-3 text-sm text-ink/60">
                    Public storefront:{" "}
                    <Link
                      href={`/store/${overview.store.slug}`}
                      className="font-semibold text-lagoon hover:underline"
                    >
                      /store/{overview.store.slug}
                    </Link>
                  </p>
                </section>
              </>
            )}

            {section === "products" && (
              <>
                <section className="mt-8 rounded-panel bg-white p-5 shadow-sm ring-1 ring-lagoon/10 sm:p-7">
                  <h2 className="font-display text-xl font-bold">
                    Your categories
                  </h2>
                  <form
                    onSubmit={addCategory}
                    className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]"
                  >
                    <input
                      required
                      maxLength={80}
                      value={categoryName}
                      onChange={(event) => setCategoryName(event.target.value)}
                      placeholder="Category name"
                      aria-label="Category name"
                      className="rounded-xl border border-lagoon/20 px-4 py-3"
                    />
                    <input
                      maxLength={240}
                      value={categoryDescription}
                      onChange={(event) =>
                        setCategoryDescription(event.target.value)
                      }
                      placeholder="Description (optional)"
                      aria-label="Category description"
                      className="rounded-xl border border-lagoon/20 px-4 py-3"
                    />
                    <label className="text-sm font-semibold">
                      Display image
                      <input
                        ref={categoryImageInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(event) =>
                          setCategoryImageFile(event.target.files?.[0] ?? null)
                        }
                        className="mt-1 block w-full rounded-xl border border-lagoon/20 px-3 py-2 text-xs font-normal"
                      />
                    </label>
                    <button
                      disabled={busy}
                      className="rounded-full bg-danfo px-5 py-3 font-semibold text-ink disabled:opacity-60"
                    >
                      {editingCategoryId ? "Save category" : "Add category"}
                    </button>
                    {editingCategoryId && (
                      <button
                        type="button"
                        onClick={cancelCategoryEdit}
                        className="rounded-full border border-lagoon/20 px-5 py-3 font-semibold"
                      >
                        Cancel
                      </button>
                    )}
                  </form>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {categories.map((category) => (
                      <div
                        key={category.id}
                        className="inline-flex items-center gap-2 rounded-full bg-mist py-1.5 pl-2 pr-2 text-sm font-semibold"
                      >
                        {category.imageUrl && (
                          <img
                            src={productImageUrl(category.imageUrl)}
                            alt=""
                            className="h-8 w-8 rounded-full object-cover"
                          />
                        )}
                        <span>{category.name}</span>
                        <button
                          type="button"
                          title={`Edit ${category.name}`}
                          aria-label={`Edit ${category.name}`}
                          onClick={() => editCategory(category)}
                          className="grid h-8 w-8 place-items-center rounded-full text-lagoon hover:bg-white"
                        >
                          <Pencil aria-hidden className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title={`Delete ${category.name}`}
                          aria-label={`Delete ${category.name}`}
                          disabled={busy}
                          onClick={() => void deleteCategory(category)}
                          className="grid h-8 w-8 place-items-center rounded-full text-zobo-700 hover:bg-white disabled:opacity-50"
                        >
                          <Trash2 aria-hidden className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                    {!categories.length && (
                      <p className="text-sm text-ink/60">
                        Create a category before listing your first product.
                      </p>
                    )}
                  </div>
                </section>

                <section className="mt-8 rounded-panel bg-white p-5 shadow-sm ring-1 ring-lagoon/10 sm:p-7">
                  <h2 className="font-display text-xl font-bold">
                    {editingId ? "Edit product" : "Add a product"}
                  </h2>
                  <form
                    ref={productFormRef}
                    onSubmit={saveProduct}
                    className="mt-5 scroll-mt-24 grid gap-4 md:grid-cols-2"
                  >
                    <label className="text-sm font-semibold">
                      Product name
                      <input
                        required
                        maxLength={160}
                        value={draft.name}
                        onChange={(event) =>
                          setDraft({ ...draft, name: event.target.value })
                        }
                        className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                    </label>
                    <label className="text-sm font-semibold md:col-span-2">
                      Short product summary
                      <input
                        required
                        maxLength={180}
                        value={draft.shortDescription}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            shortDescription: event.target.value,
                          })
                        }
                        className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                      <span className="mt-1 block font-normal text-ink/60">
                        Shown on product cards. Up to 180 characters.
                      </span>
                    </label>
                    <label className="text-sm font-semibold">
                      Category
                      <select
                        required
                        value={draft.category}
                        onChange={(event) =>
                          setDraft({ ...draft, category: event.target.value })
                        }
                        className="mt-2 w-full rounded-xl border border-lagoon/20 bg-white px-4 py-3 font-normal"
                      >
                        <option value="" disabled>
                          Select a category
                        </option>
                        {categories.map((category) => (
                          <option key={category.id} value={category.slug}>
                            {category.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm font-semibold">
                      Price (₦)
                      <input
                        required
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={draft.price}
                        onChange={(event) =>
                          setDraft({ ...draft, price: event.target.value })
                        }
                        className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                    </label>
                    <label className="text-sm font-semibold">
                      Sale price (optional)
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={draft.salePrice}
                        onChange={(event) =>
                          setDraft({ ...draft, salePrice: event.target.value })
                        }
                        className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                    </label>
                    <label className="text-sm font-semibold">
                      Stock
                      <input
                        required
                        type="number"
                        min="0"
                        step="1"
                        value={draft.stock}
                        onChange={(event) =>
                          setDraft({ ...draft, stock: event.target.value })
                        }
                        className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                    </label>
                    <fieldset className="md:col-span-2">
                      <legend className="text-sm font-semibold">
                        Available sizes (optional)
                      </legend>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {productSizes.map((size) => (
                          <label
                            key={size}
                            className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium ${
                              selectedSizes.includes(size)
                                ? "border-lagoon bg-lagoon text-white"
                                : "border-lagoon/20 bg-white text-ink hover:bg-lagoon/5"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={selectedSizes.includes(size)}
                              onChange={(event) =>
                                setSelectedSizes((current) =>
                                  event.target.checked
                                    ? [...current, size]
                                    : current.filter((entry) => entry !== size),
                                )
                              }
                              className="sr-only"
                            />
                            {size}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <label className="text-sm font-semibold">
                      Product images{!editingId ? " (required)" : ""}
                      <input
                        ref={productImagesInputRef}
                        disabled={imageFiles.length === 4}
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(event) => {
                          const selected = Array.from(
                            event.target.files ?? [],
                          );
                          event.currentTarget.value = "";
                          if (selected.length + imageFiles.length > 4) {
                            setError(
                              `You can add ${4 - imageFiles.length} more image${imageFiles.length === 3 ? "" : "s"} (4 maximum).`,
                            );
                            return;
                          }
                          if (
                            selected.some(
                              (file) => file.size > 20 * 1024 * 1024,
                            )
                          ) {
                            setError("Each image must be no larger than 20 MB.");
                            return;
                          }
                          setImageFiles((current) => [...current, ...selected]);
                          setError("");
                        }}
                        className="mt-2 block w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                      <span className="mt-1 block font-normal text-ink/60">
                        Add up to 4 images. You can choose them one at a time;
                        new images replace the current gallery when editing.
                      </span>
                      {imageFiles.length > 0 && (
                        <ul className="mt-2 space-y-1">
                          {imageFiles.map((file, index) => (
                            <li
                              key={`${file.name}-${file.lastModified}-${index}`}
                              className="flex items-center justify-between gap-2 rounded-lg bg-mist px-3 py-2 font-normal"
                            >
                              <span className="min-w-0 truncate">
                                {index + 1}. {file.name}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setImageFiles((current) =>
                                    current.filter((_, fileIndex) => fileIndex !== index),
                                  )
                                }
                                className="shrink-0 text-zobo"
                                aria-label={`Remove ${file.name}`}
                              >
                                Remove
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {editingId && !imageFiles.length &&
                        products.find((product) => product.id === editingId)
                          ?.images?.length ? (
                          <span className="mt-1 block font-normal text-ink/70">
                            {products.find((product) => product.id === editingId)
                              ?.images?.length}{" "}
                            current image
                            {products.find((product) => product.id === editingId)
                              ?.images?.length === 1
                              ? ""
                              : "s"}{" "}
                            will be kept.
                          </span>
                        ) : null}
                    </label>
                    <label className="text-sm font-semibold md:col-span-2">
                      Description
                      <textarea
                        required
                        rows={3}
                        value={draft.description}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            description: event.target.value,
                          })
                        }
                        className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                    </label>
                    <div className="flex gap-2 md:col-span-2">
                      <button
                        disabled={busy || !categories.length}
                        className="rounded-full bg-lagoon px-5 py-3 font-semibold text-white disabled:opacity-60"
                      >
                        {editingId ? "Save changes" : "Publish product"}
                      </button>
                      {editingId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setDraft(blankProduct);
                            setSelectedSizes([]);
                            setImageFiles([]);
                            if (productImagesInputRef.current)
                              productImagesInputRef.current.value = "";
                          }}
                          className="rounded-full border border-lagoon/20 px-5 py-3 font-semibold"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </form>
                </section>

                <section className="mt-8">
                  <h2 className="font-display text-2xl font-bold">
                    Your products{" "}
                    <span className="text-base font-normal text-ink/60">
                      ({products.length})
                    </span>
                  </h2>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {products.map((product) => (
                      <article
                        key={product.id}
                        className="rounded-panel bg-white p-4 shadow-sm ring-1 ring-lagoon/10"
                      >
                        <img
                          src={productImageUrl(product.image)}
                          alt=""
                          className="h-44 w-full rounded-xl bg-mist object-cover"
                        />
                        <h3 className="mt-3 font-display font-bold">
                          {product.name}
                        </h3>
                        <p className="mt-1 text-sm text-ink/65">
                          {product.category} · {product.stock} in stock
                        </p>
                        <p className="mt-2 font-semibold">
                          {money(product.salePrice ?? product.price)}
                        </p>
                        <div className="mt-3 flex gap-2">
                          <button
                            disabled={busy}
                            onClick={() => editProduct(product)}
                            className="rounded-full bg-lagoon/10 px-4 py-2 text-sm font-semibold text-lagoon"
                          >
                            Edit
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => void deleteProduct(product)}
                            className="rounded-full bg-zobo/10 px-4 py-2 text-sm font-semibold text-zobo-700"
                          >
                            Delete
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                  {!products.length && (
                    <p className="mt-4 rounded-panel bg-mist p-6 text-ink/70">
                      No products yet. Add a category and publish your first
                      product.
                    </p>
                  )}
                </section>
              </>
            )}

            {section === "orders" && (
              <section className="mt-10">
                <h2 className="font-display text-2xl font-bold">
                  Orders for your store{" "}
                  <span className="text-base font-normal text-ink/60">
                    ({orders.length})
                  </span>
                </h2>
                <div className="mt-4 space-y-4">
                  {orders.map((order) => (
                    <article
                      key={order.id}
                      className="rounded-panel bg-white p-5 shadow-sm ring-1 ring-lagoon/10"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="font-display font-bold">
                            {order.orderNumber}
                          </h3>
                          <p className="mt-1 text-sm text-ink/70">
                            {order.customerName} · {order.customerEmail}
                          </p>
                          <p className="mt-1 text-sm text-ink/70">
                            {order.items
                              .map((item) => `${item.name} × ${item.quantity}`)
                              .join(", ")}
                          </p>
                        </div>
                        <p className="font-semibold">{money(order.total)}</p>
                      </div>
                      <div className="mt-4 flex flex-wrap items-end gap-3">
                        <label className="text-sm font-semibold">
                          Tracking number
                          <input
                            maxLength={100}
                            value={tracking[order.id] ?? order.trackingNo ?? ""}
                            onChange={(event) =>
                              setTracking({
                                ...tracking,
                                [order.id]: event.target.value,
                              })
                            }
                            className="mt-1 block rounded-xl border border-lagoon/20 px-3 py-2 font-normal"
                          />
                        </label>
                        <label className="text-sm font-semibold">
                          Fulfillment status
                          <select
                            value={order.status.toUpperCase()}
                            onChange={(event) =>
                              void updateOrder(order, event.target.value)
                            }
                            disabled={busy}
                            className="mt-1 block rounded-xl border border-lagoon/20 bg-white px-3 py-2 font-normal"
                          >
                            {[
                              "PENDING",
                              "PROCESSING",
                              "SHIPPED",
                              "DELIVERED",
                              "CANCELLED",
                            ].map((value) => (
                              <option key={value}>{value}</option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void updateOrder(order, order.status)}
                          className="rounded-full border border-lagoon/20 px-4 py-2 text-sm font-semibold disabled:opacity-60"
                        >
                          Save tracking
                        </button>
                        <span className="rounded-full bg-mist px-3 py-2 text-sm capitalize">
                          {order.status.toLowerCase()}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
                {!orders.length && (
                  <p className="mt-4 rounded-panel bg-mist p-6 text-ink/70">
                    Orders containing your products will appear here.
                  </p>
                )}
              </section>
            )}

            {section === "tracking" && (
              <section aria-labelledby="seller-tracking-heading">
                <h2
                  id="seller-tracking-heading"
                  className="font-display text-2xl font-bold"
                >
                  Tracking
                </h2>
                <p className="mt-1 text-sm text-ink/70">
                  Add tracking details and move active orders to shipped.
                </p>
                <div className="mt-5 space-y-4">
                  {trackingOrders.length ? (
                    trackingOrders.map((order) => (
                      <article
                        key={order.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-panel bg-white p-5 shadow-sm ring-1 ring-lagoon/10"
                      >
                        <div>
                          <h3 className="font-display font-bold">
                            {order.orderNumber}
                          </h3>
                          <p className="mt-1 text-sm text-ink/70">
                            {order.customerName} · {order.status}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label
                            className="sr-only"
                            htmlFor={`seller-tracking-${order.id}`}
                          >
                            Tracking number for {order.orderNumber}
                          </label>
                          <input
                            id={`seller-tracking-${order.id}`}
                            maxLength={100}
                            value={tracking[order.id] ?? order.trackingNo ?? ""}
                            onChange={(event) =>
                              setTracking({
                                ...tracking,
                                [order.id]: event.target.value,
                              })
                            }
                            placeholder="Tracking number"
                            className="rounded-full border border-lagoon/20 px-4 py-2"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void updateOrder(order, order.status)
                            }
                            className="rounded-full border border-lagoon/20 px-4 py-2 font-semibold disabled:opacity-60"
                          >
                            Save tracking
                          </button>
                          {order.status.toLowerCase() !== "shipped" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void updateOrder(order, "SHIPPED")}
                              className="rounded-full bg-danfo px-4 py-2 font-semibold text-ink disabled:opacity-60"
                            >
                              Mark shipped
                            </button>
                          )}
                        </div>
                      </article>
                    ))
                  ) : (
                    <p className="rounded-panel bg-mist p-6 text-ink/70">
                      There are no orders ready for tracking.
                    </p>
                  )}
                </div>
              </section>
            )}

            {section === "delivered" && (
              <section aria-labelledby="seller-delivered-heading">
                <h2
                  id="seller-delivered-heading"
                  className="font-display text-2xl font-bold"
                >
                  Delivered orders
                </h2>
                <div className="mt-5 space-y-3">
                  {deliveredOrders.length ? (
                    deliveredOrders.map((order) => (
                      <article
                        key={order.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-panel bg-white p-5 shadow-sm ring-1 ring-lagoon/10"
                      >
                        <div>
                          <h3 className="font-display font-bold">
                            {order.orderNumber}
                          </h3>
                          <p className="mt-1 text-sm text-ink/70">
                            {order.customerName} · {order.customerEmail}
                          </p>
                          {order.trackingNo && (
                            <p className="mt-1 text-sm text-ink/70">
                              Tracking: {order.trackingNo}
                            </p>
                          )}
                        </div>
                        <span className="rounded-full bg-lagoon/10 px-3 py-1 text-sm font-semibold text-lagoon">
                          {money(order.total)} · Delivered
                        </span>
                      </article>
                    ))
                  ) : (
                    <p className="rounded-panel bg-mist p-6 text-ink/70">
                      No delivered orders yet.
                    </p>
                  )}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

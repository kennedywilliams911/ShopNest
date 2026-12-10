"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { API, useAuth } from "@/lib/auth";
import { productImageUrl, type StoreCategory } from "@/lib/data";
import { estimatedDelivery } from "@/lib/payments";
import { AnalyticsDashboard } from "@/components/admin/analytics-dashboard";

type AdvertMedia = {
  id: string;
  title: string;
  description: string;
  url: string;
  mediaType: "image" | "video";
  createdAt: string;
};

type Overview = {
  totalSales: number;
  totalOrders: number;
  totalCustomers: number;
  totalProducts: number;
  lowStock: number;
};
type ContactSettings = {
  email: string;
  phone: string;
  facebookUrl: string;
  youtubeUrl: string;
  tiktokUrl: string;
  instagramUrl: string;
  twitterUrl: string;
};

type AdminProduct = {
  id: string;
  name: string;
  slug: string;
  description: string;
  shortDescription: string;
  category: string;
  price: number;
  salePrice?: number;
  unitCost?: number | null;
  stock: number;
  isPreOrder: boolean;
  preOrderAvailableAt?: string | null;
  sizes?: string[];
  colors?: string[];
  featured: boolean;
  showInPickedForToday: boolean;
  showInDealsWorthGrabbing: boolean;
  published: boolean;
  image: string;
  images?: string[];
};

type AdminOrder = {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  total: number;
  upfrontAmount: number;
  amountPaid: number;
  deliveryBalance: number;
  status: string;
  isPreOrder: boolean;
  paymentStatus: string;
  paymentMethod: string;
  createdAt: string;
  items: {
    id?: string;
    productId?: string;
    name: string;
    quantity: number;
    unitCost?: number | null;
    image?: string | null;
  }[];
  tracking: {
    status: string;
    trackingNo: string | null;
    updatedAt: string;
  } | null;
};

type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  blocked: boolean;
  avatarUrl?: string | null;
  createdAt: string | null;
};

type Draft = {
  name: string;
  description: string;
  shortDescription: string;
  sizesText: string;
  colorsText: string;
  category: string;
  price: string;
  salePrice: string;
  unitCost: string;
  stock: string;
  isPreOrder: boolean;
  preOrderAvailableAt: string;
  showInPickedForToday: boolean;
  showInDealsWorthGrabbing: boolean;
};

type Filter = "all" | "low" | "out";
type AdminSection =
  | "dashboard"
  | "categories"
  | "products"
  | "pre-orders"
  | "orders"
  | "tracking"
  | "delivered"
  | "users"
  | "contact"
  | "adverts";
const emptyDraft: Draft = {
  name: "",
  description: "",
  shortDescription: "",
  sizesText: "",
  colorsText: "",
  category: "",
  price: "",
  salePrice: "",
  unitCost: "",
  stock: "0",
  isPreOrder: false,
  preOrderAvailableAt: "",
  showInPickedForToday: false,
  showInDealsWorthGrabbing: false,
};
const emptyCategoryDraft = { name: "", description: "" };
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_ADVERT_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_ADVERT_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_VIDEO_ADVERTS = 4;

async function responseData<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof data.error === "string"
        ? data.error
        : `The request failed (${response.status}).`,
    );
  }
  return data as T;
}

function readFileDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read the selected file."));
    };
    reader.onerror = () =>
      reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

const money = (value: number) => `₦${value.toLocaleString("en-NG")}`;
const normalizeRole = (role: string | null | undefined) =>
  role
    ?.trim()
    .toLowerCase()
    .replace(/[^a-z]/g, "") ?? "";

export default function AdminPage() {
  const { user, ready, authFetch } = useAuth();
  const [data, setData] = useState<Overview | null>(null);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [categoryDraft, setCategoryDraft] = useState(emptyCategoryDraft);
  const [categoryImageFile, setCategoryImageFile] = useState<File | null>(null);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null,
  );
  const categoryImageInputRef = useRef<HTMLInputElement>(null);
  const [savingCategory, setSavingCategory] = useState(false);
  const [categorySaved, setCategorySaved] = useState<
    "created" | "updated" | null
  >(null);
  const [state, setState] = useState<"loading" | "ok" | "error" | "forbidden">(
    "loading",
  );
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [nameFilter, setNameFilter] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const productImagesInputRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [section, setSection] = useState<AdminSection>("dashboard");
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>(
    {},
  );
  const [updatingOrderId, setUpdatingOrderId] = useState("");
  const [updatingUserId, setUpdatingUserId] = useState("");
  const [contactDraft, setContactDraft] = useState<ContactSettings>({
    email: "",
    phone: "",
    facebookUrl: "",
    youtubeUrl: "",
    tiktokUrl: "",
    instagramUrl: "",
    twitterUrl: "",
  });
  const [loadingContact, setLoadingContact] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [contactError, setContactError] = useState("");
  const [contactSaved, setContactSaved] = useState(false);
  const [adverts, setAdverts] = useState<AdvertMedia[]>([]);
  const [advertTitle, setAdvertTitle] = useState("");
  const [advertDescription, setAdvertDescription] = useState("");
  const [advertFile, setAdvertFile] = useState<File | null>(null);
  const advertFileInputRef = useRef<HTMLInputElement>(null);
  const [loadingAdverts, setLoadingAdverts] = useState(false);
  const [savingAdvert, setSavingAdvert] = useState(false);
  const [deletingAdvertId, setDeletingAdvertId] = useState("");
  const [advertError, setAdvertError] = useState("");
  const [advertSaved, setAdvertSaved] = useState(false);

  const loadDashboard = useCallback(async () => {
    setState("loading");
    setError("");
    try {
      const usersResponse = await authFetch("/api/admin/users");
      if (usersResponse.status === 403) {
        setState("forbidden");
        return;
      }
      const userList = await responseData<{ users: AdminUser[] }>(
        usersResponse,
      );

      const [
        overviewResponse,
        productsResponse,
        categoriesResponse,
        ordersResponse,
      ] = await Promise.all([
        authFetch("/api/admin/overview"),
        authFetch("/api/admin/products"),
        authFetch("/api/admin/categories"),
        authFetch("/api/admin/orders"),
      ]);
      if (
        overviewResponse.status === 403 ||
        productsResponse.status === 403 ||
        categoriesResponse.status === 403 ||
        ordersResponse.status === 403
      ) {
        setState("forbidden");
        return;
      }
      const [overview, productList, categoryList, orderList] =
        await Promise.all([
          responseData<Overview>(overviewResponse),
          responseData<{ products: AdminProduct[] }>(productsResponse),
          responseData<{ categories: StoreCategory[] }>(categoriesResponse),
          responseData<{ orders: AdminOrder[] }>(ordersResponse),
        ]);
      setData(overview);
      setProducts(productList.products);
      setCategories(categoryList.categories);
      setOrders(orderList.orders);
      setUsers(userList.users);
      setState("ok");
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load admin data.",
      );
      setState("error");
    }
  }, [authFetch, user?.id, user?.role]);

  useEffect(() => {
    if (ready && user) void loadDashboard();
  }, [ready, user, loadDashboard]);

  useEffect(() => {
    if (!ready || !user || state !== "ok" || section !== "contact") return;
    let active = true;
    setLoadingContact(true);
    setContactError("");
    void authFetch("/api/contact")
      .then((response) => responseData<ContactSettings>(response))
      .then((contact) => {
        if (active) setContactDraft(contact);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setContactError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load contact details.",
          );
        }
      })
      .finally(() => {
        if (active) setLoadingContact(false);
      });
    return () => {
      active = false;
    };
  }, [authFetch, ready, section, state, user]);

  useEffect(() => {
    if (!ready || !user || state !== "ok" || section !== "adverts") return;
    let active = true;
    setLoadingAdverts(true);
    setAdvertError("");
    void authFetch("/api/admin/adverts")
      .then((response) =>
        responseData<{ adverts: AdvertMedia[] }>(response),
      )
      .then((payload) => {
        if (active) setAdverts(payload.adverts);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setAdvertError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load adverts.",
          );
        }
      })
      .finally(() => {
        if (active) setLoadingAdverts(false);
      });
    return () => {
      active = false;
    };
  }, [authFetch, ready, section, state, user]);

  const saveContact = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingContact(true);
    setContactError("");
    setContactSaved(false);
    try {
      const saved = await responseData<ContactSettings>(
        await authFetch("/api/admin/contact", {
          method: "PUT",
          body: JSON.stringify(contactDraft),
        }),
      );
      setContactDraft(saved);
      setContactSaved(true);
      window.dispatchEvent(new Event("shopnest:contact-updated"));
    } catch (saveError) {
      setContactError(
        saveError instanceof Error
          ? saveError.message
          : "Could not save contact details.",
      );
    } finally {
      setSavingContact(false);
    }
  };

  const saveAdvert = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!advertFile) {
      setAdvertError("Choose an image or video to upload.");
      return;
    }
    const isVideo = advertFile.type.startsWith("video/");
    const videoAdvertCount = adverts.filter(
      (advert) => advert.mediaType === "video",
    ).length;
    if (isVideo && videoAdvertCount >= MAX_VIDEO_ADVERTS) {
      setAdvertError(
        "You can have no more than 4 video adverts. Remove one before adding another.",
      );
      return;
    }
    const maxAdvertBytes = isVideo
      ? MAX_ADVERT_VIDEO_BYTES
      : MAX_ADVERT_IMAGE_BYTES;
    if (advertFile.size > maxAdvertBytes) {
      setAdvertError(
        `${isVideo ? "Video" : "Image"} must be no larger than ${isVideo ? 50 : 20} MB.`,
      );
      return;
    }
    setSavingAdvert(true);
    setAdvertError("");
    setAdvertSaved(false);
    try {
      const payload = await responseData<{ advert: AdvertMedia }>(
        await authFetch("/api/admin/adverts", {
          method: "POST",
          body: JSON.stringify({
            title: advertTitle,
            description: advertDescription,
            media: await readFileDataUrl(advertFile),
          }),
        }),
      );
      setAdverts((current) => [payload.advert, ...current]);
      setAdvertTitle("");
      setAdvertDescription("");
      setAdvertFile(null);
      setAdvertSaved(true);
      if (advertFileInputRef.current) advertFileInputRef.current.value = "";
    } catch (saveError) {
      setAdvertError(
        saveError instanceof Error
          ? saveError.message
          : "Could not upload advert media.",
      );
    } finally {
      setSavingAdvert(false);
    }
  };

  const deleteAdvert = async (advert: AdvertMedia) => {
    if (!window.confirm("Remove this advert from the landing page?")) return;
    setDeletingAdvertId(advert.id);
    setAdvertError("");
    try {
      await responseData(
        await authFetch(`/api/admin/adverts/${advert.id}`, {
          method: "DELETE",
        }),
      );
      setAdverts((current) => current.filter((entry) => entry.id !== advert.id));
    } catch (deleteError) {
      setAdvertError(
        deleteError instanceof Error
          ? deleteError.message
          : "Could not remove advert.",
      );
    } finally {
      setDeletingAdvertId("");
    }
  };

  const startCategoryEdit = (category: StoreCategory) => {
    setEditingCategoryId(category.id);
    setCategoryDraft({
      name: category.name,
      description: category.description,
    });
    setCategoryImageFile(null);
    if (categoryImageInputRef.current) {
      categoryImageInputRef.current.value = "";
    }
    setCategorySaved(null);
    setError("");
    document
      .getElementById("category-form")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const cancelCategoryEdit = () => {
    setEditingCategoryId(null);
    setCategoryDraft(emptyCategoryDraft);
    setCategoryImageFile(null);
    if (categoryImageInputRef.current) {
      categoryImageInputRef.current.value = "";
    }
    setCategorySaved(null);
    setError("");
  };

  const saveCategory = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingCategory(true);
    setCategorySaved(null);
    setError("");
    let activeStep = categoryImageFile
      ? "uploading the image"
      : "saving the category";
    try {
      let imageUrl: string | undefined;
      if (categoryImageFile) {
        const upload = await responseData<{ image: string }>(
          await authFetch("/api/admin/uploads", {
            method: "POST",
            body: JSON.stringify({
              image: await readFileDataUrl(categoryImageFile),
            }),
          }),
        );
        imageUrl = upload.image;
      }

      activeStep = "saving the category";
      const endpoint = editingCategoryId
        ? `/api/admin/categories/${encodeURIComponent(editingCategoryId)}`
        : "/api/admin/categories";
      const { category } = await responseData<{ category: StoreCategory }>(
        await authFetch(endpoint, {
          method: editingCategoryId ? "PATCH" : "POST",
          body: JSON.stringify({
            ...categoryDraft,
            ...(imageUrl ? { imageUrl } : {}),
          }),
        }),
      );
      setCategories((current) =>
        [
          ...current.filter(
            (entry) =>
              entry.id !== category.id && entry.slug !== category.slug,
          ),
          category,
        ].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setCategoryDraft(emptyCategoryDraft);
      setCategoryImageFile(null);
      setEditingCategoryId(null);
      if (categoryImageInputRef.current) {
        categoryImageInputRef.current.value = "";
      }
      setCategorySaved(editingCategoryId ? "updated" : "created");
    } catch (saveError) {
      setError(
        saveError instanceof TypeError
          ? `Could not reach the API while ${activeStep}. Check that the backend is running at ${API}.`
          : saveError instanceof Error
            ? saveError.message
            : "Could not save category.",
      );
    } finally {
      setSavingCategory(false);
    }
  };

  const sectionProducts = useMemo(
    () =>
      section === "pre-orders"
        ? products.filter((product) => product.isPreOrder)
        : products,
    [products, section],
  );
  const visibleProducts = useMemo(
    () =>
      sectionProducts.filter((product) => {
        const matchesStock =
          filter === "low"
            ? product.stock > 0 && product.stock <= 10
            : filter === "out"
              ? product.stock <= 0
              : true;
        const matchesCategory =
          !categoryFilter || product.category === categoryFilter;
        const matchesName = product.name
          .toLocaleLowerCase()
          .includes(nameFilter.trim().toLocaleLowerCase());
        return matchesStock && matchesCategory && matchesName;
      }),
    [categoryFilter, filter, nameFilter, sectionProducts],
  );

  const startCreate = () => {
    setEditingId(null);
    setDraft({
      ...emptyDraft,
      category: categories[0]?.slug ?? "",
      isPreOrder: section === "pre-orders",
    });
    setImageFiles([]);
    if (productImagesInputRef.current)
      productImagesInputRef.current.value = "";
    setCreating(true);
    setError("");
  };

  const startEdit = (product: AdminProduct) => {
    setCreating(false);
    setEditingId(product.id);
    setDraft({
      name: product.name,
      description: product.description,
      shortDescription: product.shortDescription ?? "",
      sizesText: product.sizes?.join(", ") ?? "",
      colorsText: product.colors?.join(", ") ?? "",
      category: product.category,
      price: String(product.price),
      salePrice: product.salePrice ? String(product.salePrice) : "",
      unitCost: product.unitCost == null ? "" : String(product.unitCost),
      stock: String(product.stock),
      isPreOrder: product.isPreOrder,
      preOrderAvailableAt: product.preOrderAvailableAt ?? "",
      showInPickedForToday: Boolean(product.showInPickedForToday),
      showInDealsWorthGrabbing: Boolean(product.showInDealsWorthGrabbing),
    });
    setImageFiles([]);
    if (productImagesInputRef.current)
      productImagesInputRef.current.value = "";
    setError("");
  };

  const saveProduct = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const images = await Promise.all(
        imageFiles.map(async (file) => {
          const upload = await authFetch("/api/admin/uploads", {
            method: "POST",
            body: JSON.stringify({ image: await readFileDataUrl(file) }),
          });
          return (await responseData<{ image: string }>(upload)).image;
        }),
      );
      if (creating && !images.length)
        throw new Error("Choose at least one product image.");

      const body = {
        ...draft,
        shortDescription: draft.shortDescription.trim(),
        sizes: draft.sizesText
          .split(",")
          .map((size) => size.trim())
          .filter(Boolean),
        colors: draft.colorsText
          .split(",")
          .map((color) => color.trim())
          .filter(Boolean),
        price: Number(draft.price),
        salePrice: draft.salePrice ? Number(draft.salePrice) : null,
        unitCost: draft.unitCost ? Number(draft.unitCost) : null,
        stock: Number(draft.stock),
        preOrderAvailableAt: draft.isPreOrder
          ? draft.preOrderAvailableAt
          : null,
        ...(images.length ? { images } : {}),
      };
      const endpoint = creating
        ? "/api/admin/products"
        : `/api/admin/products/${editingId}`;
      const response = await authFetch(endpoint, {
        method: creating ? "POST" : "PATCH",
        body: JSON.stringify(body),
      });
      await responseData<{ product: AdminProduct }>(response);
      setCreating(false);
      setEditingId(null);
      setImageFiles([]);
      if (productImagesInputRef.current)
        productImagesInputRef.current.value = "";
      await loadDashboard();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Could not save product.",
      );
    } finally {
      setSaving(false);
    }
  };

  const closeForm = () => {
    setCreating(false);
    setEditingId(null);
    setImageFiles([]);
    if (productImagesInputRef.current)
      productImagesInputRef.current.value = "";
    setError("");
  };

  const preOrderProductCount = products.filter(
    (product) => product.isPreOrder,
  ).length;
  const preOrderOrderCount = orders.filter((order) => order.isPreOrder).length;
  const stats = data && [
    { label: "Total sales", value: money(data.totalSales), wide: true },
    { label: "Orders", value: data.totalOrders },
    { label: "Customers", value: data.totalCustomers },
    { label: "Products", value: products.length },
    {
      label: "Low stock (1–10)",
      value: products.filter(
        (product) => product.stock > 0 && product.stock <= 10,
      ).length,
      warn: products.some(
        (product) => product.stock > 0 && product.stock <= 10,
      ),
    },
    {
      label: "Out of stock",
      value: products.filter((product) => product.stock <= 0).length,
      warn: products.some((product) => product.stock <= 0),
    },
    {
      label: "Pre-Order",
      value: `${preOrderProductCount} products · ${preOrderOrderCount} orders`,
    },
  ];

  const showForm = creating || editingId !== null;
  const editingCategory = categories.find(
    (category) => category.id === editingCategoryId,
  );
  const deliveredOrders = orders.filter(
    (order) => order.status.toLowerCase() === "delivered",
  );

  const updateOrderStatus = async (order: AdminOrder, status: string) => {
    setUpdatingOrderId(order.id);
    setError("");
    try {
      await responseData(
        await authFetch(`/api/admin/orders/${order.id}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status }),
        }),
      );
      await loadDashboard();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Could not update order.",
      );
    } finally {
      setUpdatingOrderId("");
    }
  };

  const recordDeliveryPayment = async (order: AdminOrder) => {
    setUpdatingOrderId(order.id);
    setError("");
    try {
      await responseData(
        await authFetch(`/api/admin/orders/${order.id}/delivery-payment`, {
          method: "PATCH",
        }),
      );
      await loadDashboard();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Could not record delivery payment.",
      );
    } finally {
      setUpdatingOrderId("");
    }
  };

  const updateOrderPreOrder = async (order: AdminOrder) => {
    setUpdatingOrderId(order.id);
    setError("");
    try {
      await responseData(
        await authFetch(`/api/admin/orders/${order.id}/pre-order`, {
          method: "PATCH",
          body: JSON.stringify({ isPreOrder: !order.isPreOrder }),
        }),
      );
      await loadDashboard();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Could not update pre-order status.",
      );
    } finally {
      setUpdatingOrderId("");
    }
  };

  const saveTracking = async (order: AdminOrder) => {
    setUpdatingOrderId(order.id);
    setError("");
    try {
      await responseData(
        await authFetch(`/api/admin/orders/${order.id}/tracking`, {
          method: "PATCH",
          body: JSON.stringify({
            trackingNo:
              trackingDrafts[order.id] ?? order.tracking?.trackingNo ?? "",
            status:
              order.status.toLowerCase() === "delivered"
                ? "delivered"
                : "shipped",
          }),
        }),
      );
      await loadDashboard();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Could not save tracking details.",
      );
    } finally {
      setUpdatingOrderId("");
    }
  };

  const toggleUserBlock = async (entry: AdminUser) => {
    setUpdatingUserId(entry.id);
    setError("");
    try {
      await responseData(
        await authFetch(`/api/admin/users/${entry.id}/block`, {
          method: "PATCH",
          body: JSON.stringify({ blocked: !entry.blocked }),
        }),
      );
      await loadDashboard();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Could not update user access.",
      );
    } finally {
      setUpdatingUserId("");
    }
  };

  const deleteUser = async (entry: AdminUser) => {
    if (
      !window.confirm(
        `Permanently delete ${entry.name} (${entry.email})? This cannot be undone. Users with order history cannot be deleted.`,
      )
    ) {
      return;
    }
    setUpdatingUserId(entry.id);
    setError("");
    try {
      await responseData(
        await authFetch(`/api/admin/users/${entry.id}`, { method: "DELETE" }),
      );
      await loadDashboard();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Could not delete user.",
      );
    } finally {
      setUpdatingUserId("");
    }
  };

  const navigation: { id: AdminSection; label: string; count?: number }[] = [
    { id: "dashboard", label: "Dashboard" },
    { id: "categories", label: "Categories", count: categories.length },
    { id: "products", label: "Products", count: products.length },
    {
      id: "pre-orders",
      label: "Pre-Order",
      count: preOrderProductCount,
    },
    { id: "orders", label: "Orders", count: orders.length },
    {
      id: "tracking",
      label: "Tracking",
      count: orders.filter((order) =>
        ["processing", "shipped"].includes(order.status.toLowerCase()),
      ).length,
    },
    { id: "delivered", label: "Delivered", count: deliveredOrders.length },
    { id: "users", label: "Users", count: users.length },
    {
      id: "adverts",
      label: "Adverts and Promotions",
      count: adverts.length,
    },
    { id: "contact", label: "Contact" },
  ];
  const videoAdvertCount = adverts.filter(
    (advert) => advert.mediaType === "video",
  ).length;

  return (
    <main className="container-shell pb-12 pt-6 sm:pb-16 sm:pt-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">
            Admin dashboard
          </h1>
          <p className="mt-2 text-ink/70">
            Manage products, orders, customers, and platform settings.
          </p>
        </div>
        {state === "ok" &&
          (section === "products" || section === "pre-orders") && (
            <button
              type="button"
              onClick={startCreate}
              className="rounded-full bg-lagoon px-6 py-3 font-semibold text-white hover:bg-lagoon-700"
            >
              {section === "pre-orders" ? "Add pre-order item" : "Add product"}
            </button>
          )}
      </div>

      {ready && !user && (
        <div className="mt-6 rounded-panel bg-mist p-8">
          <p className="font-semibold">
            Sign in with an administrator account to manage products.
          </p>
          <Link
            href="/login?next=/admin"
            className="mt-4 inline-block rounded-full bg-danfo px-6 py-3 font-semibold text-ink"
          >
            Sign in
          </Link>
        </div>
      )}
      {user && state === "loading" && (
        <p className="mt-6 text-ink/70">Loading admin dashboard…</p>
      )}
      {state === "forbidden" && (
        <div
          role="alert"
          className="mt-6 rounded-panel bg-zobo/10 p-6 text-zobo-700"
        >
          <p className="font-semibold">This account isn’t an administrator.</p>
        </div>
      )}
      {state === "error" && (
        <div
          role="alert"
          className="mt-6 rounded-panel bg-zobo/10 p-6 text-zobo-700"
        >
          <p className="font-semibold">Couldn’t load admin dashboard</p>
          <p className="mt-1 text-sm">
            {error ||
              `Check that the backend is running at ${API}, then refresh.`}
          </p>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="mt-4 rounded-full border border-zobo/30 px-4 py-2 font-semibold"
          >
            Try again
          </button>
        </div>
      )}
      {state === "ok" && error && (
        <p
          role="alert"
          className="mt-5 rounded-xl bg-zobo/10 px-4 py-3 text-sm font-semibold text-zobo-700"
        >
          {error}
        </p>
      )}

      {state === "ok" && stats && (
        <div className="mt-6 grid min-w-0 gap-5 sm:mt-8 sm:gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside
            className="min-w-0 rounded-panel bg-white p-3 shadow-sm ring-1 ring-lagoon/10 lg:sticky lg:top-24 lg:h-fit lg:p-4"
            aria-label="Admin sections"
          >
            <p className="hidden px-3 py-2 text-xs font-bold uppercase tracking-wider text-ink/50 lg:block">
              Management
            </p>
            <nav
              className="flex gap-2 overflow-x-auto pb-1 lg:mt-2 lg:grid lg:grid-cols-1 lg:overflow-visible lg:pb-0"
              aria-label="Admin navigation"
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
                      className={`rounded-full px-2 py-0.5 text-xs ${section === item.id ? "bg-white/15" : "bg-mist"}`}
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
                {stats && (
                  <div className="gradient-poster rounded-[24px] p-2 sm:rounded-[36px] sm:p-4">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {stats.map((stat) => (
                        <div
                          key={stat.label}
                          className={`glass rounded-[18px] p-4 sm:rounded-[24px] sm:p-6 ${stat.wide ? "sm:col-span-2" : ""}`}
                        >
                          <p className="text-sm text-white/85">{stat.label}</p>
                          {stat.label === "Pre-Order" ? (
                            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-white/90">
                              <span>{preOrderProductCount} products</span>
                              <span>{preOrderOrderCount} orders</span>
                            </div>
                          ) : (
                            <p
                              className={`mt-2 break-words font-display font-bold ${stat.wide ? "text-3xl sm:text-4xl" : "text-2xl sm:text-3xl"} ${stat.warn ? "text-danfo" : ""}`}
                            >
                              {stat.value}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <AnalyticsDashboard />
              </>
            )}

            {section === "categories" && (
              <section aria-labelledby="categories-heading">
                <h2
                  id="categories-heading"
                  className="font-display text-2xl font-bold"
                >
                  Product categories
                </h2>
                <p className="mt-1 text-sm text-ink/70">
                  Categories are shared across the marketplace and appear on the
                  landing page.
                </p>
                <form
                  id="category-form"
                  onSubmit={saveCategory}
                  className="mt-5 grid gap-4 rounded-panel bg-white p-5 shadow-sm ring-1 ring-lagoon/10"
                >
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="font-display text-xl font-bold">
                      {editingCategoryId ? "Edit category" : "Create a category"}
                    </h3>
                    {editingCategoryId && (
                      <button
                        type="button"
                        onClick={cancelCategoryEdit}
                        className="rounded-full px-4 py-2 text-sm font-semibold hover:bg-lagoon/10"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                  <label className="text-sm font-semibold">
                    Category name
                    <input
                      required
                      value={categoryDraft.name}
                      onChange={(event) => {
                        setCategoryDraft({
                          ...categoryDraft,
                          name: event.target.value,
                        });
                        setCategorySaved(null);
                      }}
                      className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                    />
                  </label>
                  <label className="text-sm font-semibold">
                    Description
                    <textarea
                      rows={3}
                      value={categoryDraft.description}
                      onChange={(event) => {
                        setCategoryDraft({
                          ...categoryDraft,
                          description: event.target.value,
                        });
                        setCategorySaved(null);
                      }}
                      className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                    />
                  </label>
                  <label className="text-sm font-semibold">
                    Display image {editingCategoryId ? "(optional)" : ""}
                    <input
                      ref={categoryImageInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null;
                        setCategorySaved(null);
                        if (file && file.size > MAX_IMAGE_BYTES) {
                          setCategoryImageFile(null);
                          setError("Image must be no larger than 20 MB.");
                          event.target.value = "";
                          return;
                        }
                        if (
                          file &&
                          !["image/jpeg", "image/png", "image/webp"].includes(
                            file.type,
                          )
                        ) {
                          setCategoryImageFile(null);
                          setError("Choose a JPEG, PNG, or WebP image.");
                          event.target.value = "";
                          return;
                        }
                        setError("");
                        setCategoryImageFile(file);
                      }}
                      className="mt-2 block w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                    />
                    <span className="mt-1 block font-normal text-ink/60">
                      JPEG, PNG, or WebP, up to 20 MB.
                      {editingCategoryId &&
                        " Leave this empty to keep the current image."}
                    </span>
                  </label>
                  {editingCategory?.imageUrl && !categoryImageFile && (
                    <div className="flex items-center gap-3 text-sm text-ink/70">
                      <Image
                        src={productImageUrl(editingCategory.imageUrl)}
                        alt=""
                        width={80}
                        height={64}
                        className="h-16 w-20 rounded-lg object-cover"
                      />
                      Current display image
                    </div>
                  )}
                  {categoryImageFile && (
                    <p className="text-sm text-ink/70">
                      Selected: {categoryImageFile.name}
                    </p>
                  )}
                  {categorySaved && (
                    <p role="status" className="text-sm font-medium text-lagoon">
                      {categorySaved === "updated"
                        ? "Category updated."
                        : "Category saved. It will appear on the landing page."}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={savingCategory}
                    className="w-fit rounded-full bg-lagoon px-5 py-3 font-semibold text-white disabled:opacity-60"
                  >
                    {savingCategory
                      ? "Saving…"
                      : editingCategoryId
                        ? "Save changes"
                        : "Create category"}
                  </button>
                </form>

                <div className="mt-6 divide-y divide-lagoon/10 rounded-panel bg-white px-5 shadow-sm ring-1 ring-lagoon/10">
                  {categories.map((category) => (
                    <article
                      key={category.id}
                      className="flex items-center gap-4 py-4"
                    >
                      {category.imageUrl && (
                        <Image
                          src={productImageUrl(category.imageUrl)}
                          alt=""
                          width={80}
                          height={64}
                          className="h-16 w-20 shrink-0 rounded-lg object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <h3 className="font-semibold">{category.name}</h3>
                        <p className="mt-1 text-sm text-ink/60">
                          /{category.slug}
                        </p>
                        {category.description && (
                          <p className="mt-1 text-sm text-ink/70">
                            {category.description}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => startCategoryEdit(category)}
                        className="ml-auto shrink-0 rounded-full border border-lagoon/20 px-4 py-2 text-sm font-semibold text-lagoon hover:bg-lagoon/10"
                      >
                        Edit
                      </button>
                    </article>
                  ))}
                  {!categories.length && (
                    <p className="py-6 text-sm text-ink/70">
                      No product categories have been created yet.
                    </p>
                  )}
                </div>
              </section>
            )}

            {(section === "products" || section === "pre-orders") && (
              <>
                {showForm && (
                  <form
                    onSubmit={saveProduct}
                    className="mt-6 rounded-panel border border-lagoon/10 bg-white p-4 shadow-sm sm:mt-8 sm:p-8"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <h2 className="font-display text-xl font-bold">
                        {creating
                          ? section === "pre-orders"
                            ? "Add a pre-order item"
                            : "Add a product"
                          : "Edit product"}
                      </h2>
                      <button
                        type="button"
                        onClick={closeForm}
                        className="rounded-full px-4 py-2 text-sm font-semibold hover:bg-lagoon/10"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="mt-6 grid gap-5 md:grid-cols-2">
                      <label className="text-sm font-semibold">
                        Product name
                        <input
                          required
                          value={draft.name}
                          onChange={(event) =>
                            setDraft({ ...draft, name: event.target.value })
                          }
                          className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                        />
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
                          min="0.01"
                          step="0.01"
                          type="number"
                          value={draft.price}
                          onChange={(event) =>
                            setDraft({ ...draft, price: event.target.value })
                          }
                          className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                        />
                      </label>
                      <label className="text-sm font-semibold">
                        Sale price (₦, optional)
                        <input
                          min="0.01"
                          step="0.01"
                          type="number"
                          value={draft.salePrice}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              salePrice: event.target.value,
                              showInDealsWorthGrabbing: event.target.value
                                ? draft.showInDealsWorthGrabbing
                                : false,
                            })
                          }
                          className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                        />
                      </label>
                      <fieldset className="md:col-span-2">
                        <legend className="text-sm font-semibold">
                          Homepage placement
                        </legend>
                        <div className="mt-2 flex flex-wrap gap-4">
                          <label className="inline-flex items-center gap-2 text-sm font-medium">
                            <input
                              type="checkbox"
                              checked={draft.showInPickedForToday}
                              onChange={(event) =>
                                setDraft({
                                  ...draft,
                                  showInPickedForToday: event.target.checked,
                                })
                              }
                              className="size-4 accent-lagoon"
                            />
                            Picked for today
                          </label>
                          <label
                            className={`inline-flex items-center gap-2 text-sm font-medium ${
                              draft.salePrice ? "" : "text-ink/50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={draft.showInDealsWorthGrabbing}
                              disabled={!draft.salePrice}
                              onChange={(event) =>
                                setDraft({
                                  ...draft,
                                  showInDealsWorthGrabbing: event.target.checked,
                                })
                              }
                              className="size-4 accent-lagoon"
                            />
                            Deals worth grabbing
                          </label>
                        </div>
                        <p className="mt-1 text-xs text-ink/60">
                          Deals worth grabbing requires a sale price.
                        </p>
                      </fieldset>
                      <label className="text-sm font-semibold">
                        Unit cost (₦, optional)
                        <input
                          min="0"
                          step="0.01"
                          type="number"
                          value={draft.unitCost}
                          onChange={(event) =>
                            setDraft({ ...draft, unitCost: event.target.value })
                          }
                          className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                        />
                        <span className="mt-1 block text-xs font-normal text-ink/60">
                          Used for future order profit reporting.
                        </span>
                      </label>
                      <label className="text-sm font-semibold">
                        Stock quantity
                        <input
                          required
                          min="0"
                          step="1"
                          type="number"
                          value={draft.stock}
                          onChange={(event) =>
                            setDraft({ ...draft, stock: event.target.value })
                          }
                          className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                        />
                      </label>
                      <label className="flex items-center gap-3 text-sm font-semibold md:col-span-2">
                        <input
                          type="checkbox"
                          checked={draft.isPreOrder}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              isPreOrder: event.target.checked,
                            })
                          }
                          className="size-4 accent-lagoon"
                        />
                        Available for pre-order
                      </label>
                      {draft.isPreOrder && (
                        <label className="text-sm font-semibold">
                          Expected availability date
                          <input
                            required
                            type="date"
                            value={draft.preOrderAvailableAt}
                            onChange={(event) =>
                              setDraft({
                                ...draft,
                                preOrderAvailableAt: event.target.value,
                              })
                            }
                            className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                          />
                          <span className="mt-1 block text-xs font-normal text-ink/60">
                            The date and year customers can expect the item in the store.
                          </span>
                        </label>
                      )}
                      <label className="text-sm font-semibold md:col-span-2">
                        Short product summary
                        <input
                          required
                          maxLength={180}
                          type="text"
                          value={draft.shortDescription}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              shortDescription: event.target.value,
                            })
                          }
                          className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                        />
                        <span className="mt-1 block text-xs font-normal text-ink/60">
                          A quick description shown on product cards. Up to 180 characters.
                        </span>
                      </label>
                      <label className="text-sm font-semibold md:col-span-2">
                        Available sizes or options (optional)
                        <input
                          type="text"
                          value={draft.sizesText}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              sizesText: event.target.value,
                            })
                          }
                          placeholder="XS, S, M, L or 38, 39, 40"
                          className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                        />
                        <span className="mt-1 block text-xs font-normal text-ink/60">
                          Separate sizes or options with commas. These will appear on the product card.
                        </span>
                      </label>
                      <label className="text-sm font-semibold md:col-span-2">
                        Available colors (optional)
                        <input
                          type="text"
                          value={draft.colorsText}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              colorsText: event.target.value,
                            })
                          }
                          placeholder="Black, Navy blue, White"
                          className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                        />
                        <span className="mt-1 block text-xs font-normal text-ink/60">
                          Separate colors with commas. These will appear on the product card.
                        </span>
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
                      <label className="text-sm font-semibold md:col-span-2">
                        Product images {creating ? "(required)" : "(optional)"}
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
                                (file) => file.size > MAX_IMAGE_BYTES,
                              )
                            ) {
                              setError("Each image must be no larger than 20 MB.");
                              return;
                            }
                            setError("");
                            setImageFiles((current) => [...current, ...selected]);
                          }}
                          className="mt-2 block w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                        />
                        <span className="mt-1 block font-normal text-ink/60">
                          Add up to 4 JPEG, PNG, or WebP images (20 MB each).
                          New images replace the current gallery when editing.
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
                                      current.filter(
                                        (_, fileIndex) => fileIndex !== index,
                                      ),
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
                              {products.find(
                                (product) => product.id === editingId,
                              )?.images?.length}{" "}
                              current image
                              {products.find(
                                (product) => product.id === editingId,
                              )?.images?.length === 1
                                ? ""
                                : "s"}{" "}
                              will be kept.
                            </span>
                          ) : null}
                      </label>
                    </div>
                    {error && (
                      <p
                        role="alert"
                        className="mt-4 rounded-xl bg-zobo/10 px-4 py-3 text-sm font-semibold text-zobo-700"
                      >
                        {error}
                      </p>
                    )}
                    <button
                      disabled={saving}
                      className="mt-6 rounded-full bg-danfo px-6 py-3 font-semibold text-ink hover:bg-danfo-600 disabled:opacity-60"
                    >
                      {saving
                        ? "Saving…"
                        : creating
                          ? section === "pre-orders"
                            ? "Create pre-order item"
                            : "Create product"
                          : "Save changes"}
                    </button>
                  </form>
                )}

                <section className="mt-10" aria-labelledby="products-heading">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h2
                        id="products-heading"
                        className="font-display text-2xl font-bold"
                      >
                        {section === "pre-orders"
                          ? "Pre-order items"
                          : "Products"}
                      </h2>
                      <p className="mt-1 text-sm text-ink/70">
                        {visibleProducts.length} of {sectionProducts.length}{" "}
                        {section === "pre-orders"
                          ? "pre-order items"
                          : "products"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="text-sm font-semibold">
                        Filter by category
                        <select
                          value={categoryFilter}
                          onChange={(event) =>
                            setCategoryFilter(event.target.value)
                          }
                          className="mt-1 block w-full min-w-0 rounded-full border border-lagoon/20 bg-white px-4 py-2.5 font-normal sm:min-w-48 sm:w-auto"
                        >
                          <option value="">All categories</option>
                          {categories.map((category) => (
                            <option key={category.id} value={category.slug}>
                              {category.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-sm font-semibold">
                        Search by product name
                        <input
                          type="search"
                          value={nameFilter}
                          onChange={(event) =>
                            setNameFilter(event.target.value)
                          }
                          placeholder="Enter product name"
                          className="mt-1 block w-full min-w-0 rounded-full border border-lagoon/20 px-4 py-2.5 font-normal sm:min-w-56 sm:w-auto"
                        />
                      </label>
                    </div>
                    <div
                      className="flex flex-wrap gap-2"
                      role="group"
                      aria-label="Filter products by stock"
                    >
                      {(
                        [
                          [
                            "all",
                            section === "pre-orders"
                              ? "All pre-orders"
                              : "All products",
                          ],
                          ["low", "Low stock"],
                          ["out", "Out of stock"],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={filter === value}
                          onClick={() => setFilter(value)}
                          className={`rounded-full px-4 py-2 text-sm font-semibold ${filter === value ? "bg-lagoon text-white" : "bg-mist text-ink hover:bg-lagoon/15"}`}
                        >
                          {label}{" "}
                          {value === "low"
                            ? `(${sectionProducts.filter((product) => product.stock > 0 && product.stock <= 10).length})`
                            : value === "out"
                              ? `(${sectionProducts.filter((product) => product.stock <= 0).length})`
                              : ""}
                        </button>
                      ))}
                    </div>
                  </div>

                  {visibleProducts.length ? (
                    <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      {visibleProducts.map((product) => {
                        const editing = editingId === product.id;
                        const stockClass =
                          product.stock <= 0
                            ? "bg-zobo/10 text-zobo-700"
                            : product.stock <= 10
                              ? "bg-danfo/20 text-ink"
                              : "bg-lagoon/10 text-lagoon";
                        return (
                          <article
                            key={product.id}
                            className="overflow-hidden rounded-panel border border-lagoon/10 bg-white"
                          >
                            <div className="flex gap-3 p-3 sm:gap-4 sm:p-4">
                              <div className="size-16 shrink-0 overflow-hidden rounded-xl bg-mist sm:size-24">
                                {product.image ? (
                                  <img
                                    src={productImageUrl(product.image)}
                                    alt=""
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="grid h-full place-items-center text-xs text-ink/50">
                                    No image
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <h3 className="line-clamp-2 font-semibold">
                                  {product.name}
                                </h3>
                                <p className="mt-1 text-sm text-ink/60">
                                  {categories.find(
                                    (category) =>
                                      category.slug === product.category,
                                  )?.name ?? product.category}
                                </p>
                                <p className="mt-2 font-bold">
                                  {money(product.salePrice ?? product.price)}
                                  {product.salePrice && (
                                    <span className="ml-2 text-sm font-normal text-ink/50 line-through">
                                      {money(product.price)}
                                    </span>
                                  )}
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-lagoon/10 px-3 py-3 sm:px-4">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-full px-3 py-1 text-xs font-bold ${stockClass}`}
                                >
                                  {product.stock <= 0
                                    ? "Out of stock"
                                    : product.stock <= 10
                                      ? `Low stock · ${product.stock}`
                                      : `${product.stock} in stock`}
                                </span>
                                {product.isPreOrder && (
                                  <span className="rounded-full bg-lagoon/10 px-3 py-1 text-xs font-bold text-lagoon">
                                    Pre-Order
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  editing ? closeForm() : startEdit(product)
                                }
                                className="rounded-full px-4 py-2 text-sm font-semibold text-lagoon hover:bg-lagoon/10"
                              >
                                {editing ? "Editing" : "Edit"}
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-5 rounded-panel bg-mist p-6 text-ink/70">
                      {section === "pre-orders"
                        ? "No pre-order items match these filters."
                        : "No products match this stock filter."}
                    </p>
                  )}
                </section>
              </>
            )}

            {section === "orders" && (
              <section aria-labelledby="orders-heading">
                <h2
                  id="orders-heading"
                  className="font-display text-2xl font-bold"
                >
                  Orders
                </h2>
                <div className="mt-5 space-y-4">
                  {orders.length ? (
                    orders.map((order) => (
                      <article
                        key={order.id}
                        className="min-w-0 rounded-panel bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:p-5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div>
                            <h3 className="break-all font-display text-sm font-bold sm:text-base">
                              {order.orderNumber}
                            </h3>
                            {order.isPreOrder && (
                              <span className="mt-1 inline-flex rounded-full bg-lagoon/10 px-3 py-1 text-xs font-bold text-lagoon">
                                Pre-Order
                              </span>
                            )}
                            <p className="mt-1 break-words text-sm text-ink/70">
                              {order.customerName} · {order.customerEmail}
                            </p>
                            <p className="mt-1 text-sm text-ink/70">
                              {new Date(order.createdAt).toLocaleString(
                                "en-NG",
                              )}
                            </p>
                          </div>
                          <div className="text-left sm:text-right">
                            <p className="font-bold">{money(order.total)}</p>
                            <p className="mt-1 text-sm">
                              {order.paymentMethod === "PAY_ON_DELIVERY"
                                ? "Pay on delivery"
                                : "Prepaid"}{" "}
                              · {order.paymentStatus}
                            </p>
                            {order.isPreOrder && (
                              <p className="mt-1 text-sm text-ink/70">
                                Paid {money(order.amountPaid)} of {money(order.total)}
                                {order.deliveryBalance > 0
                                  ? ` · ${money(order.deliveryBalance)} due on delivery`
                                  : ""}
                              </p>
                            )}
                          </div>
                        </div>
                        <p className="mt-3 text-sm font-semibold text-lagoon">
                          {estimatedDelivery(order.createdAt)}
                        </p>
                        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                          {order.items.map((item, index) => (
                            <li
                              key={`${item.name}-${index}`}
                              className="flex items-center gap-3 rounded-2xl bg-mist/70 p-3"
                            >
                              {item.image ? (
                                <img
                                  src={productImageUrl(item.image)}
                                  alt=""
                                  className="h-14 w-14 rounded-xl object-cover"
                                />
                              ) : (
                                <div
                                  aria-hidden="true"
                                  className="h-14 w-14 rounded-xl bg-lagoon/10"
                                />
                              )}
                              <span className="text-sm font-medium">
                                {item.name} × {item.quantity}
                              </span>
                            </li>
                          ))}
                        </ul>
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-lagoon/10 pt-4">
                          <span className="rounded-full bg-mist px-3 py-1 text-sm font-semibold">
                            {order.status}
                          </span>
                          <div className="flex flex-wrap items-center gap-3">
                            {order.isPreOrder &&
                              order.status.toLowerCase() === "delivered" &&
                              order.paymentStatus.toLowerCase() === "partial" &&
                              order.deliveryBalance > 0 && (
                                <button
                                  type="button"
                                  disabled={updatingOrderId === order.id}
                                  onClick={() => void recordDeliveryPayment(order)}
                                  className="rounded-full bg-lagoon px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                                >
                                  {updatingOrderId === order.id
                                    ? "Saving…"
                                    : "Confirm balance collected"}
                                </button>
                              )}
                            <button
                              type="button"
                              disabled={
                                updatingOrderId === order.id ||
                                (order.isPreOrder && order.deliveryBalance > 0)
                              }
                              title={
                                order.isPreOrder && order.deliveryBalance > 0
                                  ? "Settle the delivery balance before removing the pre-order label."
                                  : undefined
                              }
                              onClick={() => void updateOrderPreOrder(order)}
                              className="rounded-full border border-lagoon/20 px-4 py-2 text-sm font-semibold text-lagoon disabled:opacity-60"
                            >
                              {order.isPreOrder
                                ? "Remove pre-order"
                                : "Mark pre-order"}
                            </button>
                            <label className="flex items-center gap-2 text-sm font-semibold">
                              Update status
                              <select
                                value={order.status.toUpperCase()}
                                disabled={updatingOrderId === order.id}
                                onChange={(event) =>
                                  void updateOrderStatus(
                                    order,
                                    event.target.value,
                                  )
                                }
                                className="rounded-full border border-lagoon/20 bg-white px-3 py-2 font-normal"
                              >
                                {[
                                  "PENDING",
                                  "PAID",
                                  "PROCESSING",
                                  "SHIPPED",
                                  "DELIVERED",
                                  "CANCELLED",
                                  "REFUNDED",
                                ].map((status) => (
                                  <option key={status} value={status}>
                                    {status}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        </div>
                      </article>
                    ))
                  ) : (
                    <p className="rounded-panel bg-mist p-6 text-ink/70">
                      No orders yet.
                    </p>
                  )}
                </div>
              </section>
            )}

            {section === "tracking" && (
              <section aria-labelledby="tracking-heading">
                <h2
                  id="tracking-heading"
                  className="font-display text-2xl font-bold"
                >
                  Tracking
                </h2>
                <p className="mt-1 text-sm text-ink/70">
                  Manage tracking numbers for orders being prepared or shipped.
                </p>
                <div className="mt-5 space-y-4">
                  {orders.filter((order) =>
                    ["processing", "shipped"].includes(
                      order.status.toLowerCase(),
                    ),
                  ).length ? (
                    orders
                      .filter((order) =>
                        ["processing", "shipped"].includes(
                          order.status.toLowerCase(),
                        ),
                      )
                      .map((order) => (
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
                              htmlFor={`tracking-${order.id}`}
                            >
                              Tracking number for {order.orderNumber}
                            </label>
                            <input
                              id={`tracking-${order.id}`}
                              value={
                                trackingDrafts[order.id] ??
                                order.tracking?.trackingNo ??
                                ""
                              }
                              onChange={(event) =>
                                setTrackingDrafts({
                                  ...trackingDrafts,
                                  [order.id]: event.target.value,
                                })
                              }
                              placeholder="Tracking number"
                              className="rounded-full border border-lagoon/20 px-4 py-2"
                            />
                            <button
                              type="button"
                              disabled={updatingOrderId === order.id}
                              onClick={() => void saveTracking(order)}
                              className="rounded-full bg-lagoon px-4 py-2 font-semibold text-white disabled:opacity-60"
                            >
                              Save
                            </button>
                            {order.status.toLowerCase() !== "shipped" && (
                              <button
                                type="button"
                                disabled={updatingOrderId === order.id}
                                onClick={() =>
                                  void updateOrderStatus(order, "SHIPPED")
                                }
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
              <section aria-labelledby="delivered-heading">
                <h2
                  id="delivered-heading"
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
                          {order.tracking?.trackingNo && (
                            <p className="mt-1 text-sm text-ink/70">
                              Tracking: {order.tracking.trackingNo}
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

            {section === "adverts" && (
              <section aria-labelledby="adverts-admin-heading">
                <h2
                  id="adverts-admin-heading"
                  className="font-display text-2xl font-bold"
                >
                  Adverts and Promotions
                </h2>
                <p className="mt-1 text-sm text-ink/70">
                  Upload images or videos to display on the landing page after
                  Deals worth grabbing. Images can be up to 20 MB and videos
                  up to 50 MB. Up to 4 videos can be active at once (
                  {videoAdvertCount}/{MAX_VIDEO_ADVERTS}).
                </p>
                <form
                  onSubmit={saveAdvert}
                  className="mt-5 grid max-w-2xl gap-4 rounded-panel bg-white p-5 shadow-sm ring-1 ring-lagoon/10"
                >
                  <label className="text-sm font-semibold">
                    Title
                    {!advertFile?.type.startsWith("video/") && (
                      <span className="ml-1 font-normal text-ink/60">
                        (optional)
                      </span>
                    )}
                    <input
                      type="text"
                      maxLength={120}
                      required={advertFile?.type.startsWith("video/")}
                      value={advertTitle}
                      onChange={(event) => {
                        setAdvertTitle(event.target.value);
                        setAdvertSaved(false);
                      }}
                      placeholder="Promotion or campaign name"
                      className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                    />
                  </label>
                  <label className="text-sm font-semibold">
                    Description
                    {!advertFile?.type.startsWith("video/") && (
                      <span className="ml-1 font-normal text-ink/60">
                        (optional)
                      </span>
                    )}
                    <textarea
                      maxLength={1000}
                      required={advertFile?.type.startsWith("video/")}
                      value={advertDescription}
                      onChange={(event) => {
                        setAdvertDescription(event.target.value);
                        setAdvertSaved(false);
                      }}
                      placeholder="Describe this promotion"
                      rows={3}
                      className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                    />
                  </label>
                  <label className="text-sm font-semibold">
                    Image or video
                    <input
                      ref={advertFileInputRef}
                      id="advert-media-file"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                      onChange={(event) => {
                        const selectedFile = event.target.files?.[0] ?? null;
                        setAdvertFile(selectedFile);
                        setAdvertDescription("");
                        setAdvertError(
                          selectedFile?.type.startsWith("video/") &&
                            videoAdvertCount >= MAX_VIDEO_ADVERTS
                            ? "You can have no more than 4 video adverts. Remove one before adding another."
                            : "",
                        );
                        setAdvertSaved(false);
                      }}
                      className="mt-2 block w-full rounded-xl border border-lagoon/20 p-3 font-normal file:mr-3 file:rounded-full file:border-0 file:bg-lagoon/10 file:px-4 file:py-2 file:font-semibold file:text-lagoon"
                    />
                  </label>
                  {advertError && (
                    <p role="alert" className="text-sm text-zobo-700">
                      {advertError}
                    </p>
                  )}
                  {advertSaved && (
                    <p role="status" className="text-sm text-lagoon">
                      Advert uploaded and added to the landing page.
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={savingAdvert}
                    className="w-fit rounded-full bg-lagoon px-5 py-3 font-semibold text-white disabled:opacity-60"
                  >
                    {savingAdvert ? "Uploading…" : "Upload advert"}
                  </button>
                </form>

                <div className="mt-8">
                  <h3 className="font-display text-xl font-bold">
                    Uploaded adverts
                  </h3>
                  {loadingAdverts ? (
                    <p className="mt-4 text-ink/70">Loading adverts…</p>
                  ) : adverts.length > 0 ? (
                    <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      {adverts.map((advert) => (
                        <article
                          key={advert.id}
                          className="overflow-hidden rounded-panel bg-white shadow-sm ring-1 ring-lagoon/10"
                        >
                          {advert.mediaType === "video" ? (
                            <video
                              src={productImageUrl(advert.url)}
                              controls
                              playsInline
                              preload="metadata"
                              className="aspect-video w-full bg-ink object-cover"
                            />
                          ) : (
                            <Image
                              src={productImageUrl(advert.url)}
                              alt={advert.title || "Uploaded promotion"}
                              width={960}
                              height={640}
                              unoptimized
                              className="aspect-video w-full bg-mist object-cover"
                            />
                          )}
                          <div className="flex items-start justify-between gap-3 p-4">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold">
                                {advert.title || "Untitled promotion"}
                              </p>
                              {advert.mediaType === "video" &&
                                advert.description && (
                                  <p className="mt-1 text-sm text-ink/70">
                                    {advert.description}
                                  </p>
                                )}
                            </div>
                            <button
                              type="button"
                              disabled={deletingAdvertId === advert.id}
                              onClick={() => void deleteAdvert(advert)}
                              className="shrink-0 rounded-full border border-zobo/30 px-3 py-2 text-sm font-semibold text-zobo-700 hover:bg-zobo/10 disabled:opacity-60"
                            >
                              {deletingAdvertId === advert.id
                                ? "Removing…"
                                : "Remove"}
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-4 rounded-panel bg-mist p-5 text-sm text-ink/70">
                      No adverts uploaded yet. New uploads appear in this
                      section on the landing page.
                    </p>
                  )}
                </div>
              </section>
            )}

            {section === "contact" && (
              <section aria-labelledby="contact-settings-heading">
                <h2
                  id="contact-settings-heading"
                  className="font-display text-2xl font-bold"
                >
                  Contact details
                </h2>
                <p className="mt-1 text-sm text-ink/70">
                  These details are shown when visitors select Contact in the
                  site footer.
                </p>
                {loadingContact ? (
                  <p className="mt-5 text-ink/70">Loading contact details…</p>
                ) : (
                  <form
                    onSubmit={saveContact}
                    className="mt-5 grid max-w-2xl gap-4 rounded-panel bg-white p-5 shadow-sm ring-1 ring-lagoon/10"
                  >
                    <label className="text-sm font-semibold">
                      Contact email
                      <input
                        type="email"
                        maxLength={254}
                        value={contactDraft.email}
                        onChange={(event) => {
                          setContactDraft({
                            ...contactDraft,
                            email: event.target.value,
                          });
                          setContactSaved(false);
                        }}
                        className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                    </label>
                    <label className="text-sm font-semibold">
                      Contact phone
                      <input
                        type="tel"
                        maxLength={40}
                        value={contactDraft.phone}
                        onChange={(event) => {
                          setContactDraft({
                            ...contactDraft,
                            phone: event.target.value,
                          });
                          setContactSaved(false);
                        }}
                        className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                      />
                    </label>
                    <fieldset className="grid gap-4 border-t border-lagoon/10 pt-4">
                      <legend className="px-1 text-sm font-bold">
                        Social media profiles
                      </legend>
                      <p className="text-sm font-normal text-ink/65">
                        Add profile URLs to make the social icons in the site
                        footer link to your accounts. Leave a field blank to
                        hide that icon.
                      </p>
                      {(
                        [
                          ["facebookUrl", "Facebook", "https://facebook.com/your-page"],
                          ["youtubeUrl", "YouTube", "https://youtube.com/@your-channel"],
                          ["tiktokUrl", "TikTok", "https://tiktok.com/@your-handle"],
                          ["instagramUrl", "Instagram", "https://instagram.com/your-handle"],
                          ["twitterUrl", "Twitter / X", "https://x.com/your-handle"],
                        ] as const
                      ).map(([key, label, placeholder]) => (
                        <label key={key} className="text-sm font-semibold">
                          {label} profile URL
                          <input
                            type="url"
                            maxLength={2048}
                            value={contactDraft[key]}
                            onChange={(event) => {
                              setContactDraft({
                                ...contactDraft,
                                [key]: event.target.value,
                              });
                              setContactSaved(false);
                            }}
                            placeholder={placeholder}
                            className="mt-2 w-full rounded-xl border border-lagoon/20 px-4 py-3 font-normal"
                          />
                        </label>
                      ))}
                    </fieldset>
                    {contactError && (
                      <p role="alert" className="text-sm text-zobo-700">
                        {contactError}
                      </p>
                    )}
                    {contactSaved && (
                      <p role="status" className="text-sm text-lagoon">
                        Contact details saved.
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={savingContact}
                      className="w-fit rounded-full bg-lagoon px-5 py-3 font-semibold text-white disabled:opacity-60"
                    >
                      {savingContact ? "Saving…" : "Save contact details"}
                    </button>
                  </form>
                )}
              </section>
            )}

            {section === "users" && (
              <section aria-labelledby="users-heading">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2
                      id="users-heading"
                      className="font-display text-2xl font-bold"
                    >
                      Users and store owners
                    </h2>
                    <p className="mt-1 text-sm text-ink/70">
                      Manage customer and store-owner access.
                    </p>
                  </div>
                </div>
                <div className="mt-5 max-w-full overflow-x-auto rounded-panel bg-white shadow-sm ring-1 ring-lagoon/10">
                  <table className="w-full min-w-[680px] text-left text-sm">
                    <thead className="border-b border-lagoon/10 bg-mist/60">
                      <tr>
                        <th className="px-5 py-4 font-semibold">Profile</th>
                        <th className="px-5 py-4 font-semibold">Email</th>
                        <th className="px-5 py-4 font-semibold">Role</th>
                        <th className="px-5 py-4 font-semibold">Joined</th>
                        <th className="px-5 py-4 font-semibold">
                          Account actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-lagoon/10">
                      {users.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-5 py-4 font-semibold">
                            <div className="flex items-center gap-3">
                              {entry.avatarUrl ? (
                                <Image
                                  src={productImageUrl(entry.avatarUrl)}
                                  alt={`${entry.name} profile`}
                                  width={40}
                                  height={40}
                                  className="size-10 shrink-0 rounded-full object-cover"
                                />
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className="grid size-10 shrink-0 place-items-center rounded-full bg-lagoon/10 font-bold uppercase text-lagoon"
                                >
                                  {entry.name.trim().charAt(0) || "?"}
                                </span>
                              )}
                              <span>{entry.name}</span>
                            </div>
                          </td>
                          <td className="px-5 py-4">{entry.email}</td>
                          <td className="px-5 py-4 capitalize">{entry.role}</td>
                          <td className="px-5 py-4">
                            {entry.createdAt
                              ? new Date(entry.createdAt).toLocaleDateString(
                                  "en-NG",
                                )
                              : "—"}
                          </td>
                          <td className="px-5 py-4">
                            {normalizeRole(entry.role) === "superadmin" ? (
                              <span className="text-ink/50">
                                Protected administrator
                              </span>
                            ) : (
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={updatingUserId === entry.id}
                                  onClick={() => void toggleUserBlock(entry)}
                                  className={`rounded-full px-3 py-2 text-xs font-semibold disabled:opacity-60 ${entry.blocked ? "bg-lagoon/10 text-lagoon" : "bg-danfo/30 text-ink hover:bg-danfo/50"}`}
                                >
                                  {entry.blocked ? "Unblock" : "Block"}
                                </button>
                                {entry.role.toLowerCase() !== "store_admin" && (
                                  <button
                                    type="button"
                                    disabled={updatingUserId === entry.id}
                                    onClick={() => void deleteUser(entry)}
                                    className="rounded-full bg-zobo/10 px-3 py-2 text-xs font-semibold text-zobo-700 hover:bg-zobo/20 disabled:opacity-60"
                                  >
                                    Delete
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                      {!users.length && (
                        <tr>
                          <td colSpan={5} className="px-5 py-6 text-ink/70">
                            No users found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

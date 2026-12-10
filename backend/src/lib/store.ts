import type { ShippingAddress } from "./address.js";
import { catalogProducts } from "./catalog-products.js";

export type Role = "customer" | "super_admin" | "store_admin";

export type UserRecord = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  blocked?: boolean;
  marketingOptIn?: boolean;
  avatarUrl?: string | null;
  profileAddress?: ShippingAddress;
};

export type CategoryRecord = {
  id: string;
  name: string;
  slug: string;
  description: string;
  imageUrl?: string | null;
  active: boolean;
};

export type StoreCategoryRecord = {
  id: string;
  storeId: string;
  name: string;
  slug: string;
  description: string;
  imageUrl: string | null;
  active: boolean;
};

export type StoreRecord = {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  description: string;
  contactEmail: string;
  contactPhone: string;
};

export type ProductRecord = {
  id: string;
  name: string;
  slug: string;
  description: string;
  shortDescription: string;
  colors?: string[];
  category: string;
  price: number;
  salePrice?: number;
  stock: number;
  unitCost?: number | null;
  isPreOrder?: boolean;
  preOrderAvailableAt?: string | null;
  featured: boolean;
  showInPickedForToday?: boolean;
  showInDealsWorthGrabbing?: boolean;
  image?: string;
  images?: string[];
  sizes?: string[];
  published?: boolean;
  storeId?: string;
  storeCategory?: string;
  rating?: {
    count: number;
    average: number;
  };
};

export type CartItemRecord = {
  id?: string;
  productId: string;
  name: string;
  price: number;
  quantity: number;
  unitCost?: number | null;
  isPreOrder?: boolean;
};

export type CartRecord = {
  userId: string;
  items: CartItemRecord[];
  updatedAt?: string;
};

export type WishlistItemRecord = {
  userId: string;
  productId: string;
  createdAt: string;
};

export type OrderRecord = {
  id: string;
  orderNumber: string;
  userId: string;
  items: CartItemRecord[];
  createdAt: string;
  subtotal: number;
  shipping: number;
  shippingCost?: number | null;
  discount?: number | null;
  tax: number;
  total: number;
  isPreOrder?: boolean;
  upfrontAmount?: number;
  amountPaid?: number;
  deliveryBalance?: number;
  status:
    | "pending"
    | "paid"
    | "processing"
    | "shipped"
    | "delivered"
    | "cancelled"
    | "refunded";
  paymentStatus: "pending" | "partial" | "success" | "failed" | "refunded";
  paymentMethod: "PAY_BEFORE_DELIVERY" | "PAY_ON_DELIVERY";
  shippingAddress?: ShippingAddress;
};

export type StoreOrderRecord = {
  id: string;
  orderId: string;
  storeId: string;
  status: OrderRecord["status"];
  trackingNo: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ShipmentRecord = {
  id: string;
  orderId: string;
  status: string;
  trackingNo: string | null;
  updatedAt: string;
};

export type PasswordResetTokenRecord = {
  userId: string;
  tokenHash: string;
  expiresAt: number;
};

export type AnalyticsEventRecord = {
  id: string;
  visitorId: string;
  sessionId: string;
  eventType: string;
  path: string;
  productId?: string;
  orderId?: string;
  source?: string;
  medium?: string;
  campaign?: string;
  referrer?: string;
  createdAt: string;
};

export type ProductReturnRecord = {
  id: string;
  orderId: string;
  orderItemId: string;
  quantity: number;
  reason: string;
  createdAt: string;
};

export type CartReminderRecord = {
  id: string;
  userId: string;
  cartId: string;
  cartUpdatedAt?: string;
  potentialRevenue: number;
  sentAt?: string;
  recoveredAt?: string;
  createdAt: string;
};

export type ReviewRecord = {
  id: string;
  productId: string;
  userId: string;
  rating: number | null;
  title: string | null;
  comment: string | null;
  approved: boolean;
  createdAt: string;
};

export type AdvertMediaRecord = {
  id: string;
  title: string;
  description: string;
  url: string;
  mediaType: "image" | "video";
  createdAt: string;
};

export type Store = {
  contactSettings: {
    email: string;
    phone: string;
    facebookUrl: string;
    youtubeUrl: string;
    tiktokUrl: string;
    instagramUrl: string;
    twitterUrl: string;
  };
  users: UserRecord[];
  passwordResetTokens: PasswordResetTokenRecord[];
  categories: CategoryRecord[];
  products: ProductRecord[];
  carts: CartRecord[];
  wishlistItems: WishlistItemRecord[];
  orders: OrderRecord[];
  shipments: ShipmentRecord[];
  stores: StoreRecord[];
  storeCategories: StoreCategoryRecord[];
  storeOrders: StoreOrderRecord[];
  analyticsEvents: AnalyticsEventRecord[];
  returns: ProductReturnRecord[];
  cartReminders: CartReminderRecord[];
  reviews: ReviewRecord[];
  advertMedia: AdvertMediaRecord[];
};

const DATABASE_READINESS_CACHE_MS = 5_000;
let databaseReadinessCache:
  | { databaseUrl: string; checkedAt: number; ready: boolean }
  | undefined;
let databaseReadinessCheck:
  | { databaseUrl: string; promise: Promise<boolean> }
  | undefined;

export const isDatabaseReady = async (): Promise<boolean> => {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const isTestEnvironment =
    process.env.NODE_ENV === "test" || process.env.VITEST === "true";

  if (!databaseUrl || isTestEnvironment) {
    return false;
  }

  const now = Date.now();
  if (
    databaseReadinessCache?.databaseUrl === databaseUrl &&
    now - databaseReadinessCache.checkedAt < DATABASE_READINESS_CACHE_MS
  ) {
    return databaseReadinessCache.ready;
  }

  if (databaseReadinessCheck?.databaseUrl === databaseUrl) {
    return databaseReadinessCheck.promise;
  }

  const promise = (async () => {
    try {
      const { prisma } = await import("../lib/prisma.js");
      await prisma.$queryRaw`SELECT 1`;
      databaseReadinessCache = {
        databaseUrl,
        checkedAt: Date.now(),
        ready: true,
      };
      return true;
    } catch (error) {
      console.error(
        "[Database] Readiness check failed:",
        error instanceof Error ? `${error.name}: ${error.message}` : error,
      );
      databaseReadinessCache = {
        databaseUrl,
        checkedAt: Date.now(),
        ready: false,
      };
      return false;
    }
  })();

  databaseReadinessCheck = { databaseUrl, promise };
  try {
    return await promise;
  } finally {
    if (databaseReadinessCheck?.promise === promise) {
      databaseReadinessCheck = undefined;
    }
  }
};


export const createMemoryStore = (): Store => ({
  contactSettings: {
    email: "",
    phone: "",
    facebookUrl: "",
    youtubeUrl: "",
    tiktokUrl: "",
    instagramUrl: "",
    twitterUrl: "",
  },
  passwordResetTokens: [],
  users: [
    {
      id: "admin-1",
      name: "Admin User",
      email: "admin@shopnest.local",
      passwordHash:
        "$2a$10$gYJTo6Q2D8u0L5m7rHDnnuwJwA4zlS1yM5i5RtT0W8P3/Q8M7bKwe",
      role: "super_admin",
    },
  ],
  categories: [
    {
      id: "cat-phones",
      name: "Phones and Tablets",
      slug: "phones-and-tablets",
      description: "Smartphones and tablets",
      active: true,
    },
    {
      id: "cat-electronics",
      name: "Electronics",
      slug: "electronics",
      description: "Gadgets and accessories",
      active: true,
    },
    {
      id: "cat-fashion",
      name: "Fashion",
      slug: "fashion",
      description: "Clothing and accessories",
      active: true,
    },
    {
      id: "cat-groceries",
      name: "Groceries",
      slug: "groceries",
      description: "Everyday grocery essentials",
      active: true,
    },
    {
      id: "cat-cosmetics",
      name: "Cosmetics",
      slug: "cosmetics",
      description: "Premium skincare, makeup, and beauty essentials",
      active: true,
    },
    {
      id: "cat-drinks",
      name: "Drinks",
      slug: "drinks",
      description: "Refreshing juices, cafe drinks, and premium beverages",
      active: true,
    },
    {
      id: "cat-furniture",
      name: "Furniture",
      slug: "furniture",
      description: "Comfortable, well-crafted furniture for every room",
      active: true,
    },
    {
      id: "cat-vehicles",
      name: "Vehicles",
      slug: "vehicles",
      description: "Cars and vehicles for city driving, family trips, and work",
      active: true,
    },
    {
      id: "cat-property",
      name: "Property",
      slug: "property",
      description: "Homes and property listings in sought-after locations",
      active: true,
    },
  ],
  products: [
    {
      id: "prod-1",
      name: "iPhone 18 Pro Max",
      slug: "markethub-x12-smartphone",
      description:
        "Apple iPhone 18 Pro Max with a premium front-and-back design.",
      shortDescription: "iPhone 18 Pro Max",
      category: "phones-and-tablets",
      price: 1530000,
      stock: 18,
      featured: true,
      showInPickedForToday: true,
      image: "/featured-products/iphone-18-pro-max.jpg",
    },
    {
      id: "prod-2",
      name: "Vivid Wireless Earbuds",
      slug: "vivid-wireless-earbuds",
      description: "Noise-cancelling wireless earbuds with long battery life.",
      shortDescription: "Long-lasting wireless audio",
      category: "electronics",
      price: 35500,
      salePrice: 29900,
      stock: 40,
      featured: true,
      showInPickedForToday: true,
      showInDealsWorthGrabbing: true,
      image: "/featured-products/wireless-earbuds.jpg",
    },
    {
      id: "prod-5",
      name: "ShopNest Pro 14 Laptop",
      slug: "markethub-pro-14-laptop",
      description:
        "A versatile 14-inch laptop for work, study, and everyday use.",
      shortDescription: "Versatile 14-inch everyday laptop",
      category: "electronics",
      price: 850000,
      salePrice: 765000,
      stock: 8,
      featured: true,
      showInPickedForToday: true,
      showInDealsWorthGrabbing: true,
      image: "/featured-products/laptop.jpg",
    },
    {
      id: "prod-6",
      name: "Premium Stainless-Steel Wristwatch",
      slug: "premium-stainless-steel-wristwatch",
      description: "A refined stainless-steel wristwatch for everyday wear.",
      shortDescription: "Premium stainless-steel wristwatch",
      category: "fashion",
      price: 185000,
      salePrice: 166500,
      stock: 12,
      featured: true,
      showInDealsWorthGrabbing: true,
      image: "/featured-products/premium-watch.jpg",
    },
    {
      id: "prod-7",
      name: "Designer Eau de Parfum, 100ml",
      slug: "designer-eau-de-parfum-100ml",
      description:
        "A premium 100ml eau de parfum with a long-lasting fragrance.",
      shortDescription: "Premium designer eau de parfum, 100ml",
      category: "fashion",
      price: 95000,
      stock: 20,
      featured: true,
      image: "/featured-products/designer-perfume.jpg",
    },
    {
      id: "prod-4",
      name: "Fresh Family Grocery Pack",
      slug: "fresh-family-grocery-pack",
      description:
        "A curated mix of pantry staples and essentials for the week.",
      shortDescription: "Weekly family grocery essentials",
      category: "groceries",
      price: 22000,
      salePrice: 18900,
      stock: 66,
      featured: false,
      showInDealsWorthGrabbing: true,
      image: "/category-images/groceries.jpg",
    },
    ...catalogProducts,
  ],
  carts: [],
  wishlistItems: [],
  orders: [],
  shipments: [],
  stores: [],
  storeCategories: [],
  storeOrders: [],
  analyticsEvents: [],
  returns: [],
  cartReminders: [],
  reviews: [],
  advertMedia: [],
});

export const toSlug = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

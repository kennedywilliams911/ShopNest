import { additionalCatalogProducts } from "./catalog-products";

export type StoreCategory = {
  id: string;
  name: string;
  slug: string;
  description: string;
  imageUrl?: string | null;
};

export type StoreProduct = {
  id: string;
  name: string;
  slug: string;
  description: string;
  shortDescription: string;
  category: string;
  price: number;
  salePrice?: number;
  stock: number;
  isPreOrder?: boolean;
  preOrderAvailableAt?: string | null;
  featured: boolean;
  showInPickedForToday?: boolean;
  showInDealsWorthGrabbing?: boolean;
  rating?: {
    count: number;
    average: number;
  };
  image: string;
  images?: string[];
  sizes?: string[];
  colors?: string[];
};

export function productImageUrl(image: string): string {
  const resolvedImage =
    image ===
    "https://images.unsplash.com/photo-1600573472591-ee6a563c53d1?auto=format&fit=crop&w=900&q=82"
      ? "https://images.unsplash.com/photo-1600121848594-d8644e57abab?auto=format&fit=crop&w=900&q=82"
      : image;
  if (!resolvedImage.startsWith("/uploads/")) return resolvedImage;
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  return `${apiBaseUrl.replace(/\/$/, "")}${resolvedImage}`;
}

export const fallbackCategories: StoreCategory[] = [
  {
    id: "phones",
    name: "Phones and Tablets",
    slug: "phones-and-tablets",
    description: "Smartphones and tablets for work and play.",
  },
  {
    id: "electronics",
    name: "Electronics",
    slug: "electronics",
    description: "Audio, gadgets, and everyday tech.",
  },
  {
    id: "fashion",
    name: "Fashion",
    slug: "fashion",
    description: "Apparel and accessories for every day.",
  },
  {
    id: "groceries",
    name: "Groceries",
    slug: "groceries",
    description: "Daily essentials and pantry staples.",
  },
  {
    id: "cosmetics",
    name: "Cosmetics",
    slug: "cosmetics",
    description: "Premium skincare, makeup, and beauty essentials.",
  },
  {
    id: "drinks",
    name: "Drinks",
    slug: "drinks",
    description: "Refreshing juices, cafe drinks, and premium beverages.",
  },
  {
    id: "furniture",
    name: "Furniture",
    slug: "furniture",
    description: "Comfortable, well-crafted furniture for every room.",
  },
  {
    id: "vehicles",
    name: "Vehicles",
    slug: "vehicles",
    description: "Cars and vehicles for city driving, family trips, and work.",
  },
  {
    id: "property",
    name: "Property",
    slug: "property",
    description: "Homes and property listings in sought-after locations.",
  },
];

export const fallbackProducts: StoreProduct[] = [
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
    description: "Noise-cancelling earbuds with up to 16 hours of playtime.",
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
    id: "prod-3",
    name: "Premium Everyday Backpack",
    slug: "premium-everyday-backpack",
    description: "Lightweight, waterproof backpack for commuting and travel.",
    shortDescription: "Waterproof everyday backpack",
    category: "fashion",
    price: 19500,
    salePrice: 14900,
    stock: 12,
    featured: false,
    image:
      "https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=900&q=80",
  },
  {
    id: "prod-4",
    name: "Fresh Family Grocery Pack",
    slug: "fresh-family-grocery-pack",
    description: "A curated mix of pantry staples and essentials for the week.",
    shortDescription: "Weekly family grocery essentials",
    category: "groceries",
    price: 22000,
    salePrice: 18900,
    stock: 66,
    featured: false,
    showInDealsWorthGrabbing: true,
    image:
      "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=900&q=80",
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
    description: "A premium 100ml eau de parfum with a long-lasting fragrance.",
    shortDescription: "Premium designer eau de parfum, 100ml",
    category: "fashion",
    price: 95000,
    stock: 20,
    featured: true,
    image: "/featured-products/designer-perfume.jpg",
  },
  ...additionalCatalogProducts,
];

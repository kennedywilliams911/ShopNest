import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { catalogProducts } from "../src/lib/catalog-products.js";

const prisma = new PrismaClient();

async function main() {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminName = process.env.ADMIN_NAME?.trim() || "ShopNest Admin";

  if (Boolean(adminEmail) !== Boolean(adminPassword)) {
    throw new Error("Set both ADMIN_EMAIL and ADMIN_PASSWORD to provision an admin.");
  }

  if (adminEmail && adminPassword) {
    if (adminPassword.length < 12) {
      throw new Error("ADMIN_PASSWORD must be at least 12 characters long.");
    }

    const passwordHash = await bcrypt.hash(adminPassword, 12);
    await prisma.user.upsert({
      where: { email: adminEmail },
      update: { name: adminName, passwordHash, role: "SUPER_ADMIN" },
      create: {
        name: adminName,
        email: adminEmail,
        passwordHash,
        role: "SUPER_ADMIN",
      },
    });
    console.log(`Super administrator account provisioned for ${adminEmail}.`);
  } else {
    console.log("Admin account unchanged; set ADMIN_EMAIL and ADMIN_PASSWORD to provision one.");
  }

  await prisma.storeSetting.createMany({
    data: [
      {
        id: "store-default",
        storeName: "ShopNest Nigeria",
        currency: "NGN",
        timezone: "Africa/Lagos",
      },
    ],
    skipDuplicates: true,
  });

  const categories = [
    {
      id: "cat-phones",
      name: "Phones and Tablets",
      slug: "phones-and-tablets",
      description: "Mobile devices and accessories",
      active: true,
    },
    {
      id: "cat-electronics",
      name: "Electronics",
      slug: "electronics",
      description: "Home and office electronics",
      active: true,
    },
    {
      id: "cat-fashion",
      name: "Fashion",
      slug: "fashion",
      description: "Style and apparel",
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
  ];

  for (const category of categories) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      update: category,
      create: category,
    });
  }

  const brands = [
    {
      id: "brand-market",
      name: "ShopNest",
      slug: "markethub",
      description: "Featured in-house brand",
    },
    {
      id: "brand-vivid",
      name: "Vivid",
      slug: "vivid",
      description: "Audio and accessories",
    },
  ];

  for (const brand of brands) {
    await prisma.brand.upsert({
      where: { slug: brand.slug },
      update: brand,
      create: brand,
    });
  }

  await prisma.product.upsert({
    where: { slug: "markethub-x12-smartphone" },
    update: {
      name: "iPhone 18 Pro Max",
      description: "Apple iPhone 18 Pro Max with a premium front-and-back design.",
      shortDescription: "iPhone 18 Pro Max",
      price: 1530000,
      originalPrice: null,
    },
    create: {
      name: "iPhone 18 Pro Max",
      slug: "markethub-x12-smartphone",
      sku: "MH-X12-001",
      description: "Apple iPhone 18 Pro Max with a premium front-and-back design.",
      shortDescription: "iPhone 18 Pro Max",
      price: 1530000,
      stock: 18,
      lowStockThreshold: 10,
      featured: true,
      showInPickedForToday: true,
      published: true,
      category: { connect: { slug: "phones-and-tablets" } },
      brand: { connect: { slug: "markethub" } },
    },
  });

  const iphone = await prisma.product.findUniqueOrThrow({
    where: { slug: "markethub-x12-smartphone" },
    select: { id: true },
  });
  await prisma.productImage.updateMany({
    where: { productId: iphone.id },
    data: { isPrimary: false },
  });
  await prisma.productImage.upsert({
    where: { id: "mh-x12-iphone-front-back" },
    update: {
      productId: iphone.id,
      url: "/featured-products/iphone-18-pro-max.jpg",
      isPrimary: true,
    },
    create: {
      id: "mh-x12-iphone-front-back",
      productId: iphone.id,
      url: "/featured-products/iphone-18-pro-max.jpg",
      isPrimary: true,
    },
  });

  await prisma.product.upsert({
    where: { slug: "vivid-wireless-earbuds" },
    update: {},
    create: {
      name: "Vivid Wireless Earbuds",
      slug: "vivid-wireless-earbuds",
      sku: "VH-WE-004",
      description: "Noise-cancelling wireless earbuds with long battery life.",
      shortDescription: "Long-lasting wireless audio",
      price: 35500,
      originalPrice: 42000,
      stock: 40,
      lowStockThreshold: 8,
      featured: true,
      showInPickedForToday: true,
      showInDealsWorthGrabbing: true,
      published: true,
      category: { connect: { slug: "electronics" } },
      brand: { connect: { slug: "vivid" } },
    },
  });

  const featuredProducts = [
    {
      name: "ShopNest Pro 14 Laptop",
      slug: "markethub-pro-14-laptop",
      sku: "MH-LAPTOP-014",
      description:
        "A versatile 14-inch laptop for work, study, and everyday use.",
      shortDescription: "Versatile 14-inch everyday laptop",
      price: 765000,
      originalPrice: 850000,
      stock: 8,
      lowStockThreshold: 3,
      categorySlug: "electronics",
      image: "/featured-products/laptop.jpg",
      showInPickedForToday: true,
      showInDealsWorthGrabbing: true,
    },
    {
      name: "Premium Stainless-Steel Wristwatch",
      slug: "premium-stainless-steel-wristwatch",
      sku: "MH-WATCH-001",
      description: "A refined stainless-steel wristwatch for everyday wear.",
      shortDescription: "Premium stainless-steel wristwatch",
      price: 166500,
      originalPrice: 185000,
      stock: 12,
      lowStockThreshold: 3,
      categorySlug: "fashion",
      image: "/featured-products/premium-watch.jpg",
      showInDealsWorthGrabbing: true,
    },
    {
      name: "Designer Eau de Parfum, 100ml",
      slug: "designer-eau-de-parfum-100ml",
      sku: "MH-PERFUME-100",
      description:
        "A premium 100ml eau de parfum with a long-lasting fragrance.",
      shortDescription: "Premium designer eau de parfum, 100ml",
      price: 95000,
      stock: 20,
      lowStockThreshold: 5,
      categorySlug: "fashion",
      image: "/featured-products/designer-perfume.jpg",
    },
  ];

  const legacyCatalogProducts = [
    {
      name: "Vivid Wireless Earbuds",
      slug: "vivid-wireless-earbuds",
      sku: "VH-WE-004",
      description: "Noise-cancelling wireless earbuds with up to 16 hours of playtime.",
      shortDescription: "Long-lasting wireless audio",
      price: 29900,
      originalPrice: 35500,
      stock: 40,
      lowStockThreshold: 8,
      categorySlug: "electronics",
      image: "/featured-products/wireless-earbuds.jpg",
      showInPickedForToday: true,
      showInDealsWorthGrabbing: true,
    },
    {
      name: "Fresh Family Grocery Pack",
      slug: "fresh-family-grocery-pack",
      sku: "MH-GROCERY-FAMILYPACK",
      description: "A curated mix of pantry staples and essentials for the week.",
      shortDescription: "Weekly family grocery essentials",
      price: 18900,
      originalPrice: 22000,
      stock: 66,
      lowStockThreshold: 10,
      categorySlug: "groceries",
      image: "/category-images/groceries.jpg",
      showInDealsWorthGrabbing: true,
    },
  ];

  const productsToSeed = [
    ...featuredProducts.map((product) => ({
      ...product,
      featured: true,
      originalPrice: product.originalPrice ?? null,
      showInPickedForToday: product.showInPickedForToday ?? false,
      showInDealsWorthGrabbing: product.showInDealsWorthGrabbing ?? false,
    })),
    ...legacyCatalogProducts.map((product) => ({
      ...product,
      featured: product.slug === "vivid-wireless-earbuds",
      showInPickedForToday: product.showInPickedForToday ?? false,
      showInDealsWorthGrabbing: product.showInDealsWorthGrabbing ?? false,
    })),
    ...catalogProducts.map((product) => ({
      name: product.name,
      slug: product.slug,
      sku: product.sku,
      description: product.description,
      shortDescription: product.shortDescription,
      price: product.price,
      originalPrice: null,
      stock: product.stock,
      lowStockThreshold: Math.max(1, Math.floor(product.stock / 4)),
      categorySlug: product.category,
      image: product.image ?? "",
      featured: product.featured,
      showInPickedForToday: false,
      showInDealsWorthGrabbing: false,
    })),
  ];

  for (const product of productsToSeed) {
    const saved = await prisma.product.upsert({
      where: { sku: product.sku },
      update: {
        name: product.name,
        slug: product.slug,
        description: product.description,
        shortDescription: product.shortDescription,
        price: product.price,
        originalPrice: product.originalPrice,
        stock: product.stock,
        lowStockThreshold: product.lowStockThreshold,
        featured: product.featured,
        published: true,
        category: { connect: { slug: product.categorySlug } },
        brand: { connect: { slug: "markethub" } },
      },
      create: {
        name: product.name,
        slug: product.slug,
        sku: product.sku,
        description: product.description,
        shortDescription: product.shortDescription,
        price: product.price,
        originalPrice: product.originalPrice,
        stock: product.stock,
        lowStockThreshold: product.lowStockThreshold,
        featured: product.featured,
        showInPickedForToday: product.showInPickedForToday,
        showInDealsWorthGrabbing: product.showInDealsWorthGrabbing,
        published: true,
        category: { connect: { slug: product.categorySlug } },
        brand: { connect: { slug: "markethub" } },
      },
    });

    await prisma.productImage.updateMany({
      where: { productId: saved.id },
      data: { isPrimary: false },
    });
    await prisma.productImage.upsert({
      where: { id: `seed-${product.sku.toLowerCase()}` },
      update: { productId: saved.id, url: product.image, isPrimary: true },
      create: {
        id: `seed-${product.sku.toLowerCase()}`,
        productId: saved.id,
        url: product.image,
        isPrimary: true,
      },
    });
  }

  console.log("Seed data inserted successfully.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

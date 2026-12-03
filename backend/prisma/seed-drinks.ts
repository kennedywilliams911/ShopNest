import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { catalogProducts } from "../src/lib/catalog-products.js";

const prisma = new PrismaClient();

async function main() {
  const category = await prisma.category.upsert({
    where: { slug: "drinks" },
    update: {
      name: "Drinks",
      description: "Refreshing juices, cafe drinks, and premium beverages",
      active: true,
    },
    create: {
      id: "cat-drinks",
      name: "Drinks",
      slug: "drinks",
      description: "Refreshing juices, cafe drinks, and premium beverages",
      active: true,
    },
  });

  const brand = await prisma.brand.upsert({
    where: { slug: "markethub" },
    update: {},
    create: {
      id: "brand-market",
      name: "ShopNest",
      slug: "markethub",
      description: "Featured in-house brand",
    },
  });

  const drinks = catalogProducts.filter((product) => product.category === "drinks");
  for (const product of drinks) {
    const saved = await prisma.product.upsert({
      where: { sku: product.sku },
      update: {
        name: product.name,
        slug: product.slug,
        description: product.description,
        shortDescription: product.shortDescription,
        price: product.price,
        categoryId: category.id,
        published: true,
      },
      create: {
        name: product.name,
        slug: product.slug,
        sku: product.sku,
        description: product.description,
        shortDescription: product.shortDescription,
        price: product.price,
        stock: product.stock,
        lowStockThreshold: Math.max(1, Math.floor(product.stock / 4)),
        featured: false,
        published: true,
        categoryId: category.id,
        brandId: brand.id,
      },
    });

    await prisma.productImage.updateMany({
      where: { productId: saved.id },
      data: { isPrimary: false },
    });
    await prisma.productImage.upsert({
      where: { id: `seed-${product.sku.toLowerCase()}` },
      update: { productId: saved.id, url: product.image ?? "", isPrimary: true },
      create: {
        id: `seed-${product.sku.toLowerCase()}`,
        productId: saved.id,
        url: product.image ?? "",
        isPrimary: true,
      },
    });
  }

  console.log(`Seeded ${drinks.length} drinks products.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

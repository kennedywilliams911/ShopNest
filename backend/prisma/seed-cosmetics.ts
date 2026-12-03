import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { catalogProducts } from "../src/lib/catalog-products.js";

const prisma = new PrismaClient();

async function main() {
  const category = await prisma.category.upsert({
    where: { slug: "cosmetics" },
    update: {
      name: "Cosmetics",
      description: "Premium skincare, makeup, and beauty essentials",
      active: true,
    },
    create: {
      id: "cat-cosmetics",
      name: "Cosmetics",
      slug: "cosmetics",
      description: "Premium skincare, makeup, and beauty essentials",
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

  const cosmetics = catalogProducts.filter(
    (product) => product.category === "cosmetics",
  );

  for (const product of cosmetics) {
    const saved = await prisma.product.upsert({
      where: { slug: product.slug },
      update: {
        name: product.name,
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
      update: {
        productId: saved.id,
        url: product.image ?? "",
        isPrimary: true,
      },
      create: {
        id: `seed-${product.sku.toLowerCase()}`,
        productId: saved.id,
        url: product.image ?? "",
        isPrimary: true,
      },
    });
  }

  console.log(`Seeded ${cosmetics.length} cosmetics products.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

import type { Request, Response, Router } from "express";
import { prisma } from "../lib/prisma.js";
import {
  isDatabaseReady,
  toSlug,
  type ProductRecord,
  type Store,
} from "../lib/store.js";
import { isPlatformAdmin } from "../lib/roles.js";
import { isUploadedImageUrl, saveUploadedImage } from "../lib/uploads.js";
import { toDateOnly } from "../lib/date-only.js";
import { randomUUID } from "node:crypto";

const uploadedImage = isUploadedImageUrl;

const validProductImages = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= 4 &&
  value.every(uploadedImage);

const productImageUrls = (body: any): string[] | null => {
  if (body?.images !== undefined)
    return validProductImages(body.images) ? body.images : null;
  if (body?.image !== undefined)
    return uploadedImage(body.image) ? [body.image] : null;
  return null;
};
const productSizeOptions = ["XS", "S", "M", "L", "XL", "XXL"];
const validProductSizes = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= productSizeOptions.length &&
  value.every(
    (size) =>
      typeof size === "string" &&
      productSizeOptions.includes(size),
  ) &&
  new Set(value).size === value.length;

const mapProduct = (product: any) => {
  const images = product.images
    ?.slice()
    .sort(
      (a: any, b: any) =>
        Number(b.isPrimary) - Number(a.isPrimary) ||
        new Date(a.createdAt ?? 0).getTime() -
          new Date(b.createdAt ?? 0).getTime(),
    )
    .map((image: any) => image.url);
  const image =
    product.images?.find((entry: any) => entry.isPrimary)?.url ??
    images?.[0] ??
    product.image ??
    "";
  const sizes: string[] =
    product.variants?.map((variant: any) => variant.name) ??
    product.sizes ??
    [];
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    shortDescription: product.shortDescription?.trim() || product.description,
    category:
      product.storeCategory?.slug ??
      product.category?.slug ??
      product.storeCategory ??
      "",
    price: Number(product.originalPrice ?? product.price),
    salePrice: product.originalPrice ? Number(product.price) : undefined,
    stock: product.stock ?? 0,
    isPreOrder: Boolean(product.isPreOrder),
    preOrderAvailableAt: toDateOnly(product.preOrderAvailableAt),
    featured: Boolean(product.featured),
    published: Boolean(product.published),
    image,
    images: images?.length ? images : image ? [image] : [],
    sizes: productSizeOptions.filter((size) => sizes.includes(size)),
  };
};

const mapStore = (store: {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  description: string;
  contactEmail: string;
  contactPhone: string;
}) => ({
  id: store.id,
  name: store.name,
  slug: store.slug,
  logoUrl: store.logoUrl,
  description: store.description,
  contactEmail: store.contactEmail,
  contactPhone: store.contactPhone,
});

const hasSellerAccess = (req: Request) =>
  req.user?.role === "store_admin" || isPlatformAdmin(req.user?.role);

const resolveStore = async (req: Request, memory: Store) => {
  if (!req.user || !hasSellerAccess(req)) return null;
  if (await isDatabaseReady()) {
    return prisma.store.findUnique({ where: { ownerId: req.user.id } });
  }
  return memory.stores.find((entry) => entry.ownerId === req.user?.id) ?? null;
};

const validProductInput = (body: any) =>
  typeof body?.name === "string" &&
  body.name.trim().length > 0 &&
  body.name.length <= 160 &&
  typeof body?.description === "string" &&
  body.description.trim().length > 0 &&
  typeof body?.shortDescription === "string" &&
  body.shortDescription.trim().length > 0 &&
  body.shortDescription.trim().length <= 180 &&
  typeof body?.category === "string" &&
  body.category.trim().length > 0 &&
  Number.isFinite(Number(body.price)) &&
  Number(body.price) > 0 &&
  Number.isInteger(Number(body.stock)) &&
  Number(body.stock) >= 0;

export const registerSellerRoutes = (router: Router, memory: Store) => {
  router.get("/api/seller/dashboard", async (req: Request, res: Response) => {
    if (!hasSellerAccess(req))
      return res.status(403).json({ error: "Store owner access required." });
    const store = await resolveStore(req, memory);
    if (!store)
      return res.status(404).json({ error: "Set up your store to continue." });

    if (await isDatabaseReady()) {
      const [products, orders, sales] = await Promise.all([
        prisma.product.count({ where: { storeId: store.id } }),
        prisma.storeOrder.count({ where: { storeId: store.id } }),
        prisma.orderItem.aggregate({
          where: { storeId: store.id },
          _sum: { totalPrice: true },
        }),
      ]);
      return res.json({
        store: mapStore(store),
        totalProducts: products,
        totalOrders: orders,
        totalSales: Number(sales._sum.totalPrice ?? 0),
      });
    }

    const products = memory.products.filter(
      (product) => product.storeId === store.id,
    );
    const orders = memory.storeOrders.filter(
      (order) => order.storeId === store.id,
    );
    const totalSales = orders.reduce((sum, storeOrder) => {
      const order = memory.orders.find(
        (entry) => entry.id === storeOrder.orderId,
      );
      return (
        sum +
        (order?.items ?? [])
          .filter((item) =>
            memory.products.some(
              (product) =>
                product.id === item.productId && product.storeId === store.id,
            ),
          )
          .reduce((subtotal, item) => subtotal + item.price * item.quantity, 0)
      );
    }, 0);
    return res.json({
      store: mapStore(store),
      totalProducts: products.length,
      totalOrders: orders.length,
      totalSales,
    });
  });

  router.put("/api/seller/store", async (req: Request, res: Response) => {
    if (!hasSellerAccess(req))
      return res.status(403).json({ error: "Store owner access required." });
    const current = await resolveStore(req, memory);
    if (!current)
      return res.status(404).json({ error: "Set up your store to continue." });

    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const description =
      typeof req.body?.description === "string"
        ? req.body.description.trim()
        : "";
    const contactEmail =
      req.body?.contactEmail === undefined
        ? current.contactEmail
        : typeof req.body.contactEmail === "string"
          ? req.body.contactEmail.trim()
          : "";
    const contactPhone =
      req.body?.contactPhone === undefined
        ? current.contactPhone
        : typeof req.body.contactPhone === "string"
          ? req.body.contactPhone.trim()
          : "";
    const logoUrl = req.body?.logoUrl === null ? null : req.body?.logoUrl;
    if (
      !name ||
      name.length > 100 ||
      description.length > 500 ||
      contactEmail.length > 254 ||
      contactPhone.length > 40 ||
      (req.body?.contactEmail !== undefined &&
        typeof req.body.contactEmail !== "string") ||
      (req.body?.contactPhone !== undefined &&
        typeof req.body.contactPhone !== "string") ||
      (contactEmail !== "" &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))
    ) {
      return res.status(400).json({
        error:
          "Enter a store name (up to 100 characters), description (up to 500 characters), valid contact email, and phone (up to 40 characters).",
      });
    }
    if (logoUrl !== null && !uploadedImage(logoUrl)) {
      return res
        .status(400)
        .json({ error: "Upload a valid store logo first." });
    }

    const slug = toSlug(name) || "store";
    if (await isDatabaseReady()) {
      const duplicate = await prisma.store.findFirst({
        where: { slug, id: { not: current.id } },
      });
      if (duplicate)
        return res
          .status(409)
          .json({ error: "That store name is already in use." });
      const updated = await prisma.store.update({
        where: { id: current.id },
        data: { name, slug, description, logoUrl, contactEmail, contactPhone },
      });
      return res.json({ store: mapStore(updated) });
    }

    const duplicate = memory.stores.find(
      (entry) => entry.slug === slug && entry.id !== current.id,
    );
    if (duplicate)
      return res
        .status(409)
        .json({ error: "That store name is already in use." });
    current.name = name;
    current.slug = slug;
    current.description = description;
    current.logoUrl = logoUrl;
    current.contactEmail = contactEmail;
    current.contactPhone = contactPhone;
    return res.json({ store: mapStore(current) });
  });

  router.get("/api/seller/categories", async (req: Request, res: Response) => {
    if (!hasSellerAccess(req))
      return res.status(403).json({ error: "Store owner access required." });
    const store = await resolveStore(req, memory);
    if (!store)
      return res.status(404).json({ error: "Set up your store to continue." });
    if (await isDatabaseReady()) {
      const categories = await prisma.storeCategory.findMany({
        where: { storeId: store.id, active: true },
        orderBy: { name: "asc" },
      });
      return res.json({ categories });
    }
    return res.json({
      categories: memory.storeCategories.filter(
        (entry) => entry.storeId === store.id && entry.active,
      ),
    });
  });

  router.post("/api/seller/categories", async (req: Request, res: Response) => {
    if (!hasSellerAccess(req))
      return res.status(403).json({ error: "Store owner access required." });
    const store = await resolveStore(req, memory);
    if (!store)
      return res.status(404).json({ error: "Set up your store to continue." });
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const description =
      typeof req.body?.description === "string"
        ? req.body.description.trim()
        : "";
    const imageUrl = req.body?.imageUrl ?? null;
    const slug = toSlug(name);
    if (!name || name.length > 80 || description.length > 240 || !slug) {
      return res.status(400).json({
        error:
          "Enter a category name (up to 80 characters) and description (up to 240 characters).",
      });
    }
    if (imageUrl !== null && !uploadedImage(imageUrl)) {
      return res
        .status(400)
        .json({ error: "Upload a valid category image first." });
    }

    if (await isDatabaseReady()) {
      const category = await prisma.storeCategory
        .create({
          data: { storeId: store.id, name, slug, description, imageUrl },
        })
        .catch((error: any) => {
          if (error?.code === "P2002") return null;
          throw error;
        });
      if (!category)
        return res
          .status(409)
          .json({ error: "You already have a category with that name." });
      return res.status(201).json({ category });
    }

    if (
      memory.storeCategories.some(
        (entry) => entry.storeId === store.id && entry.slug === slug,
      )
    ) {
      return res
        .status(409)
        .json({ error: "You already have a category with that name." });
    }
    const category = {
      id: `store-category-${randomUUID()}`,
      storeId: store.id,
      name,
      slug,
      description,
      imageUrl,
      active: true,
    };
    memory.storeCategories.push(category);
    return res.status(201).json({ category });
  });

  router.patch(
    "/api/seller/categories/:id",
    async (req: Request, res: Response) => {
      if (!hasSellerAccess(req))
        return res.status(403).json({ error: "Store owner access required." });
      const store = await resolveStore(req, memory);
      if (!store)
        return res
          .status(404)
          .json({ error: "Set up your store to continue." });
      const id = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const name =
        typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const description =
        typeof req.body?.description === "string"
          ? req.body.description.trim()
          : "";
      const imageUrl = req.body?.imageUrl ?? null;
      const slug = toSlug(name);
      if (!name || name.length > 80 || description.length > 240 || !slug) {
        return res.status(400).json({
          error:
            "Enter a category name (up to 80 characters) and description (up to 240 characters).",
        });
      }
      if (imageUrl !== null && !uploadedImage(imageUrl)) {
        return res
          .status(400)
          .json({ error: "Upload a valid category image first." });
      }

      if (await isDatabaseReady()) {
        const current = await prisma.storeCategory.findFirst({
          where: { id: id ?? "", storeId: store.id },
        });
        if (!current)
          return res.status(404).json({ error: "Category not found." });
        const duplicate = await prisma.storeCategory.findFirst({
          where: { storeId: store.id, slug, id: { not: current.id } },
        });
        if (duplicate)
          return res
            .status(409)
            .json({ error: "You already have a category with that name." });
        const category = await prisma.storeCategory.update({
          where: { id: current.id },
          data: { name, slug, description, imageUrl },
        });
        return res.json({ category });
      }

      const current = memory.storeCategories.find(
        (entry) => entry.id === id && entry.storeId === store.id,
      );
      if (!current)
        return res.status(404).json({ error: "Category not found." });
      const duplicate = memory.storeCategories.some(
        (entry) =>
          entry.storeId === store.id &&
          entry.id !== current.id &&
          entry.slug === slug,
      );
      if (duplicate)
        return res
          .status(409)
          .json({ error: "You already have a category with that name." });
      if (current.slug !== slug) {
        for (const product of memory.products) {
          if (
            product.storeId === store.id &&
            product.category === current.slug
          ) {
            product.category = slug;
          }
        }
      }
      Object.assign(current, { name, slug, description, imageUrl });
      return res.json({ category: current });
    },
  );

  router.delete(
    "/api/seller/categories/:id",
    async (req: Request, res: Response) => {
      if (!hasSellerAccess(req))
        return res.status(403).json({ error: "Store owner access required." });
      const store = await resolveStore(req, memory);
      if (!store)
        return res
          .status(404)
          .json({ error: "Set up your store to continue." });
      const id = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;

      if (await isDatabaseReady()) {
        const category = await prisma.storeCategory.findFirst({
          where: { id: id ?? "", storeId: store.id },
        });
        if (!category)
          return res.status(404).json({ error: "Category not found." });
        const productCount = await prisma.product.count({
          where: { storeId: store.id, storeCategoryId: category.id },
        });
        if (productCount > 0)
          return res.status(409).json({
            error:
              "Move or delete this category's products before deleting the category.",
          });
        await prisma.storeCategory.delete({ where: { id: category.id } });
        return res.json({ success: true, id: category.id });
      }

      const index = memory.storeCategories.findIndex(
        (entry) => entry.id === id && entry.storeId === store.id,
      );
      if (index < 0)
        return res.status(404).json({ error: "Category not found." });
      const category = memory.storeCategories[index];
      if (!category)
        return res.status(404).json({ error: "Category not found." });
      const hasProducts = memory.products.some(
        (product) =>
          product.storeId === store.id && product.category === category.slug,
      );
      if (hasProducts)
        return res.status(409).json({
          error:
            "Move or delete this category's products before deleting the category.",
        });
      memory.storeCategories.splice(index, 1);
      return res.json({ success: true, id: category.id });
    },
  );

  router.get("/api/seller/products", async (req: Request, res: Response) => {
    if (!hasSellerAccess(req))
      return res.status(403).json({ error: "Store owner access required." });
    const store = await resolveStore(req, memory);
    if (!store)
      return res.status(404).json({ error: "Set up your store to continue." });
    if (await isDatabaseReady()) {
      const products = await prisma.product.findMany({
        where: { storeId: store.id },
        include: {
          category: true,
          storeCategory: true,
          images: true,
          variants: true,
        },
        orderBy: { createdAt: "desc" },
      });
      return res.json({ products: products.map(mapProduct) });
    }
    return res.json({
      products: memory.products.filter(
        (product) => product.storeId === store.id,
      ),
    });
  });

  router.post("/api/seller/products", async (req: Request, res: Response) => {
    if (!hasSellerAccess(req))
      return res.status(403).json({ error: "Store owner access required." });
    const store = await resolveStore(req, memory);
    if (!store)
      return res.status(404).json({ error: "Set up your store to continue." });
    if (!validProductInput(req.body)) {
      return res.status(400).json({
        error:
          "Enter a name, short summary (up to 180 characters), description, category, positive price, and non-negative whole-number stock.",
      });
    }
    if (
      req.body.salePrice !== undefined &&
      req.body.salePrice !== null &&
      (!Number.isFinite(Number(req.body.salePrice)) ||
        Number(req.body.salePrice) <= 0 ||
        Number(req.body.salePrice) >= Number(req.body.price))
    ) {
      return res.status(400).json({
        error:
          "Sale price must be a positive amount lower than the regular price.",
      });
    }
    if (
      req.body.sizes !== undefined &&
      !validProductSizes(req.body.sizes)
    ) {
      return res.status(400).json({
        error: "Choose valid sizes: XS, S, M, L, XL, or XXL.",
      });
    }
    const images = productImageUrls(req.body);
    if (!images)
      return res
        .status(400)
        .json({ error: "Upload between one and four valid product images." });

    if (await isDatabaseReady()) {
      const category = await prisma.storeCategory.findFirst({
        where: {
          storeId: store.id,
          slug: String(req.body.category),
          active: true,
        },
      });
      if (!category)
        return res
          .status(400)
          .json({ error: "Choose a category from your store." });
      const product = await prisma.product.create({
        data: {
          name: req.body.name.trim(),
          slug: toSlug(`${req.body.name}-${randomUUID()}`),
          sku: `SKU-${randomUUID()}`,
          description: req.body.description.trim(),
          shortDescription: req.body.shortDescription.trim(),
          price: req.body.salePrice
            ? Number(req.body.salePrice)
            : Number(req.body.price),
          originalPrice: req.body.salePrice ? Number(req.body.price) : null,
          stock: Number(req.body.stock),
          featured: false,
          published: true,
          storeId: store.id,
          storeCategoryId: category.id,
          images: {
            create: images.map((url, index) => ({
              url,
              isPrimary: index === 0,
            })),
          },
          variants: {
            create: (req.body.sizes ?? []).map((size: string) => ({
              sku: `SKU-${randomUUID()}`,
              name: size,
              price: req.body.salePrice
                ? Number(req.body.salePrice)
                : Number(req.body.price),
              stock: Number(req.body.stock),
            })),
          },
        },
        include: {
          category: true,
          storeCategory: true,
          images: true,
          variants: true,
        },
      });
      return res.status(201).json({ product: mapProduct(product) });
    }

    const category = memory.storeCategories.find(
      (entry) =>
        entry.storeId === store.id &&
        entry.slug === req.body.category &&
        entry.active,
    );
    if (!category)
      return res
        .status(400)
        .json({ error: "Choose a category from your store." });
    const product: ProductRecord = {
      id: `store-product-${randomUUID()}`,
      name: req.body.name.trim(),
      slug: toSlug(`${req.body.name}-${randomUUID()}`),
      description: req.body.description.trim(),
      shortDescription: req.body.shortDescription.trim(),
      category: category.slug,
      price: Number(req.body.price),
      salePrice: req.body.salePrice ? Number(req.body.salePrice) : undefined,
      stock: Number(req.body.stock),
      featured: false,
      published: true,
      image: images[0],
      images,
      sizes: req.body.sizes ?? [],
      storeId: store.id,
    };
    memory.products.push(product);
    return res.status(201).json({ product });
  });

  router.patch(
    "/api/seller/products/:id",
    async (req: Request, res: Response) => {
      if (!hasSellerAccess(req))
        return res.status(403).json({ error: "Store owner access required." });
      const store = await resolveStore(req, memory);
      if (!store)
        return res
          .status(404)
          .json({ error: "Set up your store to continue." });
      const id = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      if (
        req.body?.price !== undefined &&
        (!Number.isFinite(Number(req.body.price)) ||
          Number(req.body.price) <= 0)
      ) {
        return res
          .status(400)
          .json({ error: "Price must be a positive number." });
      }
      if (
        req.body?.stock !== undefined &&
        (!Number.isInteger(Number(req.body.stock)) ||
          Number(req.body.stock) < 0)
      ) {
        return res
          .status(400)
          .json({ error: "Stock must be a non-negative whole number." });
      }
      if (
        req.body?.salePrice !== undefined &&
        req.body.salePrice !== null &&
        (!Number.isFinite(Number(req.body.salePrice)) ||
          Number(req.body.salePrice) <= 0 ||
          (req.body.price !== undefined &&
            Number(req.body.salePrice) >= Number(req.body.price)))
      ) {
        return res.status(400).json({
          error:
            "Sale price must be positive and lower than the regular price.",
        });
      }
      if (
        req.body?.shortDescription !== undefined &&
        (typeof req.body.shortDescription !== "string" ||
          !req.body.shortDescription.trim() ||
          req.body.shortDescription.trim().length > 180)
      ) {
        return res.status(400).json({
          error: "Enter a short product summary (up to 180 characters).",
        });
      }
      const images =
        req.body?.images !== undefined || req.body?.image !== undefined
          ? productImageUrls(req.body)
          : undefined;
      if (images === null) {
        return res
          .status(400)
          .json({ error: "Upload between one and four valid product images." });
      }
      if (
        req.body?.sizes !== undefined &&
        !validProductSizes(req.body.sizes)
      ) {
        return res.status(400).json({
          error: "Choose valid sizes: XS, S, M, L, XL, or XXL.",
        });
      }

      if (await isDatabaseReady()) {
        const existing = await prisma.product.findFirst({
          where: { id: id ?? "", storeId: store.id },
        });
        if (!existing)
          return res.status(404).json({ error: "Product not found." });
        const category = req.body?.category
          ? await prisma.storeCategory.findFirst({
              where: {
                storeId: store.id,
                slug: String(req.body.category),
                active: true,
              },
            })
          : null;
        if (req.body?.category && !category)
          return res
            .status(400)
            .json({ error: "Choose a category from your store." });
        const updated = await prisma.product.update({
          where: { id: existing.id },
          data: {
            name:
              typeof req.body?.name === "string"
                ? req.body.name.trim()
                : undefined,
            description:
              typeof req.body?.description === "string"
                ? req.body.description.trim()
                : undefined,
            shortDescription:
              typeof req.body?.shortDescription === "string"
                ? req.body.shortDescription.trim()
                : undefined,
            price:
              req.body?.salePrice !== undefined
                ? req.body.salePrice === null
                  ? Number(
                      req.body.price ??
                        existing.originalPrice ??
                        existing.price,
                    )
                  : Number(req.body.salePrice)
                : req.body?.price !== undefined
                  ? Number(req.body.price)
                  : undefined,
            originalPrice:
              req.body?.salePrice !== undefined
                ? req.body.salePrice === null
                  ? null
                  : Number(
                      req.body.price ??
                        existing.originalPrice ??
                        existing.price,
                    )
                : req.body?.price !== undefined
                  ? null
                  : undefined,
            stock:
              req.body?.stock !== undefined
                ? Number(req.body.stock)
                : undefined,
            published:
              req.body?.published !== undefined
                ? Boolean(req.body.published)
                : undefined,
            storeCategoryId: category?.id,
            ...(images
              ? {
                  images: {
                    deleteMany: {},
                    create: images.map((url, index) => ({
                      url,
                      isPrimary: index === 0,
                    })),
                  },
                }
              : {}),
            ...(req.body?.sizes !== undefined
              ? {
                  variants: {
                    deleteMany: {},
                    create: req.body.sizes.map((size: string) => ({
                      sku: `SKU-${randomUUID()}`,
                      name: size,
                      price: Number(
                        req.body.salePrice ??
                          req.body.price ??
                          existing.price,
                      ),
                      stock:
                        req.body.stock !== undefined
                          ? Number(req.body.stock)
                          : existing.stock,
                    })),
                  },
                }
              : {}),
          },
        });
        const result = await prisma.product.findUnique({
          where: { id: updated.id },
          include: {
            category: true,
            storeCategory: true,
            images: true,
            variants: true,
          },
        });
        return res.json({ product: mapProduct(result) });
      }

      const product = memory.products.find(
        (entry) => entry.id === id && entry.storeId === store.id,
      );
      if (!product)
        return res.status(404).json({ error: "Product not found." });
      if (req.body?.category) {
        const category = memory.storeCategories.find(
          (entry) =>
            entry.storeId === store.id && entry.slug === req.body.category,
        );
        if (!category)
          return res
            .status(400)
            .json({ error: "Choose a category from your store." });
        product.category = category.slug;
      }
      if (typeof req.body?.name === "string")
        product.name = req.body.name.trim();
      if (typeof req.body?.description === "string")
        product.description = req.body.description.trim();
      if (typeof req.body?.shortDescription === "string")
        product.shortDescription = req.body.shortDescription.trim();
      if (req.body?.price !== undefined) product.price = Number(req.body.price);
      if (req.body?.salePrice !== undefined)
        product.salePrice =
          req.body.salePrice === null ? undefined : Number(req.body.salePrice);
      if (req.body?.stock !== undefined) product.stock = Number(req.body.stock);
      if (req.body?.published !== undefined)
        product.published = Boolean(req.body.published);
      if (images) {
        product.images = images;
        product.image = images[0];
      }
      if (req.body?.sizes !== undefined) product.sizes = req.body.sizes;
      return res.json({ product });
    },
  );

  router.delete(
    "/api/seller/products/:id",
    async (req: Request, res: Response) => {
      if (!hasSellerAccess(req))
        return res.status(403).json({ error: "Store owner access required." });
      const store = await resolveStore(req, memory);
      if (!store)
        return res
          .status(404)
          .json({ error: "Set up your store to continue." });
      const id = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      if (await isDatabaseReady()) {
        const result = await prisma.product.deleteMany({
          where: { id: id ?? "", storeId: store.id },
        });
        if (!result.count)
          return res.status(404).json({ error: "Product not found." });
        return res.json({ success: true, id });
      }
      const index = memory.products.findIndex(
        (entry) => entry.id === id && entry.storeId === store.id,
      );
      if (index < 0)
        return res.status(404).json({ error: "Product not found." });
      memory.products.splice(index, 1);
      return res.json({ success: true, id });
    },
  );

  router.post("/api/seller/uploads", async (req: Request, res: Response) => {
    if (!hasSellerAccess(req))
      return res.status(403).json({ error: "Store owner access required." });
    try {
      return res
        .status(201)
        .json({ image: await saveUploadedImage(req.body?.image) });
    } catch (error) {
      return res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : "Could not save uploaded image.",
      });
    }
  });

  router.get("/api/seller/orders", async (req: Request, res: Response) => {
    if (!hasSellerAccess(req))
      return res.status(403).json({ error: "Store owner access required." });
    const store = await resolveStore(req, memory);
    if (!store)
      return res.status(404).json({ error: "Set up your store to continue." });
    if (await isDatabaseReady()) {
      const storeOrders = await prisma.storeOrder.findMany({
        where: { storeId: store.id },
        include: {
          order: {
            include: {
              user: { select: { name: true, email: true } },
              items: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });
      const productIds = [
        ...new Set(
          storeOrders.flatMap((entry) =>
            entry.order.items
              .filter((item) => item.storeId === store.id)
              .map((item) => item.productId),
          ),
        ),
      ];
      const products = await prisma.product.findMany({
        where: { id: { in: productIds } },
        select: {
          id: true,
          images: { select: { url: true, isPrimary: true } },
        },
      });
      const images = new Map(
        products.map((product) => [
          product.id,
          product.images.find((image) => image.isPrimary)?.url ??
            product.images[0]?.url ??
            null,
        ]),
      );
      return res.json({
        orders: storeOrders.map((entry) => ({
          id: entry.id,
          orderNumber: entry.order.orderNumber,
          customerName: entry.order.user.name,
          customerEmail: entry.order.user.email,
          total: entry.order.items
            .filter((item) => item.storeId === store.id)
            .reduce((sum, item) => sum + Number(item.totalPrice), 0),
          status: entry.status,
          createdAt: entry.createdAt,
          trackingNo: entry.trackingNo,
          items: entry.order.items
            .filter((item) => item.storeId === store.id)
            .map((item) => ({
              name: item.productName,
              quantity: item.quantity,
              image: images.get(item.productId),
            })),
        })),
      });
    }
    return res.json({
      orders: memory.storeOrders
        .filter((entry) => entry.storeId === store.id)
        .map((entry) => {
          const order = memory.orders.find(
            (candidate) => candidate.id === entry.orderId,
          );
          const customer = memory.users.find(
            (candidate) => candidate.id === order?.userId,
          );
          const items = (order?.items ?? []).filter((item) =>
            memory.products.some(
              (product) =>
                product.id === item.productId && product.storeId === store.id,
            ),
          );
          return {
            id: entry.id,
            orderNumber: order?.orderNumber ?? entry.orderId,
            customerName: customer?.name ?? "Customer",
            customerEmail: customer?.email ?? "",
            total: items.reduce(
              (sum, item) => sum + item.price * item.quantity,
              0,
            ),
            status: entry.status,
            createdAt: entry.createdAt,
            trackingNo: entry.trackingNo,
            items: items.map((item) => ({
              name: item.name,
              quantity: item.quantity,
              image:
                memory.products.find((product) => product.id === item.productId)
                  ?.image ?? null,
            })),
          };
        }),
    });
  });

  router.patch(
    "/api/seller/orders/:id",
    async (req: Request, res: Response) => {
      if (!hasSellerAccess(req))
        return res.status(403).json({ error: "Store owner access required." });
      const store = await resolveStore(req, memory);
      if (!store)
        return res
          .status(404)
          .json({ error: "Set up your store to continue." });
      const id = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const status =
        typeof req.body?.status === "string"
          ? req.body.status.toUpperCase()
          : "";
      const trackingNo =
        typeof req.body?.trackingNo === "string"
          ? req.body.trackingNo.trim()
          : "";
      if (
        ![
          "PENDING",
          "PROCESSING",
          "SHIPPED",
          "DELIVERED",
          "CANCELLED",
        ].includes(status)
      ) {
        return res.status(400).json({ error: "Choose a valid order status." });
      }
      if (trackingNo.length > 100)
        return res
          .status(400)
          .json({ error: "Tracking number must be 100 characters or fewer." });

      if (await isDatabaseReady()) {
        const existing = await prisma.storeOrder.findFirst({
          where: { id: id ?? "", storeId: store.id },
        });
        if (!existing)
          return res.status(404).json({ error: "Order not found." });
        if (
          existing.status === "CANCELLED" &&
          ["SHIPPED", "DELIVERED"].includes(status)
        ) {
          return res
            .status(409)
            .json({ error: "A cancelled order cannot be shipped." });
        }
        const updated = await prisma.storeOrder.update({
          where: { id: existing.id },
          data: {
            status: status as
              | "PENDING"
              | "PROCESSING"
              | "SHIPPED"
              | "DELIVERED"
              | "CANCELLED",
            trackingNo: trackingNo || null,
          },
        });
        return res.json({ order: updated });
      }
      const existing = memory.storeOrders.find(
        (entry) => entry.id === id && entry.storeId === store.id,
      );
      if (!existing) return res.status(404).json({ error: "Order not found." });
      if (
        existing.status === "cancelled" &&
        ["SHIPPED", "DELIVERED"].includes(status)
      ) {
        return res
          .status(409)
          .json({ error: "A cancelled order cannot be shipped." });
      }
      existing.status = status.toLowerCase() as typeof existing.status;
      existing.trackingNo = trackingNo || null;
      existing.updatedAt = new Date().toISOString();
      return res.json({ order: existing });
    },
  );
};

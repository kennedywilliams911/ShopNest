import type { Request, Response, Router } from "express";
import { prisma } from "../lib/prisma.js";
import { isDatabaseReady, type Store } from "../lib/store.js";
import { toDateOnly } from "../lib/date-only.js";

type ProductRating = { count: number; average: number };

const getDatabaseProductRatings = async (
  productIds: string[],
): Promise<Map<string, ProductRating>> => {
  if (!productIds.length) return new Map();
  const summaries = await prisma.review.groupBy({
    by: ["productId"],
    where: {
      productId: { in: productIds },
      approved: true,
      rating: { not: null },
    },
    _avg: { rating: true },
    _count: { _all: true },
  });
  return new Map(
    summaries.map((summary) => [
      summary.productId,
      {
        count: summary._count._all,
        average: summary._avg.rating ?? 0,
      },
    ]),
  );
};

const withMemoryProductRating = (
  product: Store["products"][number],
  store: Store,
) => {
  const ratings = store.reviews
    .filter(
      (review) =>
        review.productId === product.id &&
        review.approved &&
        review.rating !== null,
    )
    .map((review) => review.rating as number);
  return {
    ...product,
    rating: {
      count: ratings.length,
      average: ratings.length
        ? ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length
        : 0,
    },
  };
};

export const mapProductRecord = (product: any, rating?: ProductRating) => {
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
    category: product.storeCategory?.slug ?? product.category?.slug ?? "",
    price: Number(product.originalPrice ?? product.price),
    salePrice: product.originalPrice ? Number(product.price) : undefined,
    stock: product.stock,
    isPreOrder: Boolean(product.isPreOrder),
    preOrderAvailableAt: toDateOnly(product.preOrderAvailableAt),
    featured: product.featured,
    showInPickedForToday: Boolean(product.showInPickedForToday),
    showInDealsWorthGrabbing: Boolean(product.showInDealsWorthGrabbing),
    ...(rating ? { rating } : {}),
    image,
    images: images?.length ? images : image ? [image] : [],
    sizes,
    colors: product.colors ?? [],
  };
};

export const registerCatalogRoutes = (router: Router, store: Store) => {
  router.get("/api/stores", async (_req: Request, res: Response) => {
    if (await isDatabaseReady()) {
      const stores = await prisma.store.findMany({
        select: {
          id: true,
          name: true,
          slug: true,
          logoUrl: true,
          description: true,
        },
        orderBy: { name: "asc" },
      });

      return res.json({ stores });
    }

    return res.json({
      stores: [...store.stores]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(
          ({
            id,
            name,
            slug,
            logoUrl,
            description,
          }) => ({
            id,
            name,
            slug,
            logoUrl,
            description,
          }),
        ),
    });
  });

  router.get("/api/categories", async (_req: Request, res: Response) => {
    if (await isDatabaseReady()) {
      const categories = await prisma.category.findMany({
        where: { active: true },
        orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
      });
      const storeCategories = await prisma.storeCategory.findMany({
        where: {
          active: true,
          store: { products: { some: { published: true } } },
        },
        orderBy: { name: "asc" },
      });

      return res.json({
        categories: [
          ...categories.map((category: any) => ({
            id: category.id,
            name: category.name,
            slug: category.slug,
            description: category.description ?? "",
            imageUrl: category.imageUrl,
            active: category.active,
          })),
          ...storeCategories.map((category) => ({
            id: category.id,
            name: category.name,
            slug: category.slug,
            description: category.description,
            imageUrl: category.imageUrl,
            active: category.active,
          })),
        ],
      });
    }

    return res.json({
      categories: [
        ...store.categories.filter((category) => category.active),
        ...store.storeCategories
          .filter(
            (category) =>
              category.active &&
              store.products.some(
                (product) =>
                  product.storeId === category.storeId &&
                  product.category === category.slug,
              ),
          )
          .map(({ id, name, slug, description, imageUrl, active }) => ({
            id,
            name,
            slug,
            description,
            imageUrl,
            active,
          })),
      ],
    });
  });

  router.get("/api/products", async (req: Request, res: Response) => {
    const search = String(req.query.search ?? "").toLowerCase();
    const category = String(req.query.category ?? "").toLowerCase();
    const preOrderOnly = req.query.preOrder === "true";
    const homepageOnly = req.query.homepage === "true";
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);

    if (await isDatabaseReady()) {
      if (homepageOnly) {
        const where = {
          published: true,
          OR: [
            { showInPickedForToday: true },
            { showInDealsWorthGrabbing: true },
          ],
        };
        const products = await prisma.product.findMany({
          where,
          include: {
            category: true,
            storeCategory: true,
            images: true,
            variants: true,
          },
          orderBy: { createdAt: "desc" },
        });
        const ratings = await getDatabaseProductRatings(
          products.map((product) => product.id),
        );

        return res.json({
          products: products.map((product) =>
            mapProductRecord(product, ratings.get(product.id)),
          ),
          page: 1,
          total: products.length,
          limit: products.length,
        });
      }

      const where: Record<string, unknown> = {
        published: true,
        ...(preOrderOnly ? { isPreOrder: true } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search } },
                { description: { contains: search } },
              ],
            }
          : {}),
        ...(category
          ? {
              OR: [
                { category: { slug: category } },
                { storeCategory: { slug: category, active: true } },
              ],
            }
          : {}),
      };
      if (category && search) {
        where.AND = [
          {
            OR: [
              { name: { contains: search } },
              { description: { contains: search } },
            ],
          },
          {
            OR: [
              { category: { slug: category } },
              { storeCategory: { slug: category, active: true } },
            ],
          },
        ];
        delete where.OR;
      }

      const [products, total] = await Promise.all([
        prisma.product.findMany({
          where,
          include: {
            category: true,
            storeCategory: true,
            images: true,
            variants: true,
          },
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { createdAt: "desc" },
        }),
        prisma.product.count({ where }),
      ]);
      const ratings = await getDatabaseProductRatings(
        products.map((product) => product.id),
      );

      return res.json({
        products: products.map((product) =>
          mapProductRecord(product, ratings.get(product.id)),
        ),
        page,
        total,
        limit,
      });
    }

    if (homepageOnly) {
      const products = store.products.filter(
        (product) =>
          product.published !== false &&
          (product.showInPickedForToday || product.showInDealsWorthGrabbing),
      );
      return res.json({
        products: products.map((product) =>
          withMemoryProductRating(product, store),
        ),
        page: 1,
        total: products.length,
        limit: products.length,
      });
    }

    const filtered = store.products.filter((product) => {
      if (!product.featured && !product.slug) return false;
      const matchesSearch =
        !search ||
        product.name.toLowerCase().includes(search) ||
        product.description.toLowerCase().includes(search);
      const matchesCategory =
        !category || product.category.toLowerCase() === category;
      const matchesPreOrder = !preOrderOnly || Boolean(product.isPreOrder);
      return matchesSearch && matchesCategory && matchesPreOrder;
    });

    const start = (page - 1) * limit;
    return res.json({
      products: filtered
        .slice(start, start + limit)
        .map((product) => withMemoryProductRating(product, store)),
      page,
      total: filtered.length,
      limit,
    });
  });

  router.get("/api/products/:slug", async (req: Request, res: Response) => {
    const slug = Array.isArray(req.params.slug)
      ? req.params.slug[0]
      : req.params.slug;

    if (await isDatabaseReady()) {
      const product = await prisma.product.findUnique({
        where: { slug },
        include: {
          category: true,
          storeCategory: true,
          images: true,
          variants: true,
        },
      });

      if (!product) {
        return res.status(404).json({ error: "Product not found." });
      }

      const ratings = await getDatabaseProductRatings([product.id]);
      return res.json({
        product: mapProductRecord(product, ratings.get(product.id)),
      });
    }

    const product = store.products.find((entry) => entry.slug === slug);
    if (!product) {
      return res.status(404).json({ error: "Product not found." });
    }

    return res.json({ product: withMemoryProductRating(product, store) });
  });

  router.get("/api/stores/:slug", async (req: Request, res: Response) => {
    const slug = Array.isArray(req.params.slug)
      ? req.params.slug[0]
      : req.params.slug;
    if (await isDatabaseReady()) {
      const sellerStore = await prisma.store.findUnique({
        where: { slug },
        include: {
          categories: {
            where: { active: true },
            orderBy: { name: "asc" },
          },
          products: {
            where: { published: true },
            include: {
              category: true,
              storeCategory: true,
              images: true,
              variants: true,
            },
            orderBy: { createdAt: "desc" },
          },
        },
      });
      if (!sellerStore)
        return res.status(404).json({ error: "Store not found." });
      const ratings = await getDatabaseProductRatings(
        sellerStore.products.map((product) => product.id),
      );
      return res.json({
        store: {
          id: sellerStore.id,
          name: sellerStore.name,
          slug: sellerStore.slug,
          logoUrl: sellerStore.logoUrl,
          description: sellerStore.description,
          contactEmail: sellerStore.contactEmail,
          contactPhone: sellerStore.contactPhone,
        },
        categories: sellerStore.categories.map(
          ({ id, name, slug, description, imageUrl }) => ({
            id,
            name,
            slug,
            description,
            imageUrl,
          }),
        ),
        products: sellerStore.products.map((product) =>
          mapProductRecord(product, ratings.get(product.id)),
        ),
      });
    }
    const sellerStore = store.stores.find((entry) => entry.slug === slug);
    if (!sellerStore)
      return res.status(404).json({ error: "Store not found." });
    return res.json({
      store: sellerStore,
      categories: store.storeCategories
        .filter(
          (category) => category.storeId === sellerStore.id && category.active,
        )
        .map(({ id, name, slug, description, imageUrl }) => ({
          id,
          name,
          slug,
          description,
          imageUrl,
        })),
      products: store.products.filter(
        (product) =>
          product.storeId === sellerStore.id && product.published !== false,
      ).map((product) => withMemoryProductRating(product, store)),
    });
  });

  router.get("/api/search", (req: Request, res: Response) => {
    return res.redirect(
      307,
      `/api/products?search=${encodeURIComponent(String(req.query.q ?? ""))}`,
    );
  });
};

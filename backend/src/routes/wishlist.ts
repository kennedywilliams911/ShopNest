import type { Request, Response, Router } from "express";
import { prisma } from "../lib/prisma.js";
import { isDatabaseReady, type Store } from "../lib/store.js";
import { mapProductRecord } from "./catalog.js";

type WishlistOwner = {
  userId: string;
  databaseReady: boolean;
};

const resolveWishlistOwner = async (
  req: Request,
  res: Response,
  store: Store,
): Promise<WishlistOwner | null> => {
  const userId = String(req.headers["x-user-id"] ?? "").trim();
  if (!userId) {
    res.status(401).json({ error: "Authentication required" });
    return null;
  }

  if (process.env.DATABASE_URL?.trim()) {
    if (!(await isDatabaseReady())) {
      res.status(503).json({ error: "Wishlist is temporarily unavailable." });
      return null;
    }
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { blocked: true },
    });
    if (!user) {
      res.status(401).json({ error: "Invalid session user" });
      return null;
    }
    if (user.blocked) {
      res.status(403).json({
        error: "This account has been blocked. Contact support for assistance.",
      });
      return null;
    }
    return { userId, databaseReady: true };
  }

  const user = store.users.find((entry) => entry.id === userId);
  if (!user) {
    res.status(401).json({ error: "Invalid session user" });
    return null;
  }
  if (user.blocked) {
    res.status(403).json({
      error: "This account has been blocked. Contact support for assistance.",
    });
    return null;
  }
  return { userId, databaseReady: false };
};

export const registerWishlistRoutes = (router: Router, store: Store) => {
  router.get("/api/wishlist", async (req: Request, res: Response) => {
    const owner = await resolveWishlistOwner(req, res, store);
    if (!owner) return;

    if (owner.databaseReady) {
      const wishlist = await prisma.wishlist.findUnique({
        where: { userId: owner.userId },
        include: { items: { orderBy: { createdAt: "desc" } } },
      });
      if (!wishlist?.items.length) return res.json({ products: [] });

      const products = await prisma.product.findMany({
        where: {
          id: { in: wishlist.items.map((item) => item.productId) },
          published: true,
        },
        include: {
          category: true,
          storeCategory: true,
          images: true,
          variants: true,
        },
      });
      const productsById = new Map(
        products.map((product) => [product.id, mapProductRecord(product)]),
      );
      return res.json({
        products: wishlist.items.flatMap((item) => {
          const product = productsById.get(item.productId);
          return product ? [product] : [];
        }),
      });
    }

    const products = store.wishlistItems
      .filter((item) => item.userId === owner.userId)
      .sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      )
      .flatMap((item) => {
        const product = store.products.find(
          (entry) =>
            entry.id === item.productId && entry.published !== false,
        );
        return product ? [product] : [];
      });
    return res.json({ products });
  });

  router.post("/api/wishlist", async (req: Request, res: Response) => {
    const owner = await resolveWishlistOwner(req, res, store);
    if (!owner) return;
    const productId =
      typeof req.body?.productId === "string"
        ? req.body.productId.trim()
        : "";
    if (!productId) {
      return res.status(400).json({ error: "productId is required." });
    }

    if (owner.databaseReady) {
      const product = await prisma.product.findFirst({
        where: { id: productId, published: true },
        select: { id: true },
      });
      if (!product) {
        return res.status(404).json({ error: "Product not found." });
      }

      const wishlist = await prisma.wishlist.upsert({
        where: { userId: owner.userId },
        update: {},
        create: { userId: owner.userId },
        select: { id: true },
      });
      await prisma.wishlistItem.upsert({
        where: {
          wishlistId_productId: {
            wishlistId: wishlist.id,
            productId: product.id,
          },
        },
        update: {},
        create: { wishlistId: wishlist.id, productId: product.id },
      });
      return res.json({ success: true, productId: product.id });
    }

    const product = store.products.find(
      (entry) => entry.id === productId && entry.published !== false,
    );
    if (!product) {
      return res.status(404).json({ error: "Product not found." });
    }

    const exists = store.wishlistItems.some(
      (item) =>
        item.userId === owner.userId && item.productId === product.id,
    );
    if (!exists) {
      store.wishlistItems.push({
        userId: owner.userId,
        productId: product.id,
        createdAt: new Date().toISOString(),
      });
    }
    return res.json({ success: true, productId: product.id });
  });

  router.delete(
    "/api/wishlist/:productId",
    async (req: Request, res: Response) => {
      const owner = await resolveWishlistOwner(req, res, store);
      if (!owner) return;
      const productId = Array.isArray(req.params.productId)
        ? req.params.productId[0]
        : req.params.productId;

      if (owner.databaseReady) {
        const wishlist = await prisma.wishlist.findUnique({
          where: { userId: owner.userId },
          select: { id: true },
        });
        if (wishlist) {
          await prisma.wishlistItem.deleteMany({
            where: { wishlistId: wishlist.id, productId },
          });
        }
        return res.json({ success: true, productId });
      }

      store.wishlistItems = store.wishlistItems.filter(
        (item) =>
          item.userId !== owner.userId || item.productId !== productId,
      );
      return res.json({ success: true, productId });
    },
  );
};

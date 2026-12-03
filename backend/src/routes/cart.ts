import type { Request, Response, Router } from "express";
import { prisma } from "../lib/prisma.js";
import { calculateCartTotal } from "../lib/marketplace.js";
import { isDatabaseReady, type Store } from "../lib/store.js";

const resolveUserId = (req: Request) =>
  (Array.isArray(req.headers["x-user-id"])
    ? req.headers["x-user-id"][0]
    : req.headers["x-user-id"]) ?? "";

export const registerCartRoutes = (router: Router, store: Store) => {
  const rejectBlockedUser = async (userId: string, res: Response) => {
    if (await isDatabaseReady()) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { blocked: true },
      });
      if (user?.blocked) {
        res.status(403).json({ error: "This account has been blocked. Contact support for assistance." });
        return true;
      }
      return false;
    }
    if (store.users.find((entry) => entry.id === userId)?.blocked) {
      res.status(403).json({ error: "This account has been blocked. Contact support for assistance." });
      return true;
    }
    return false;
  };

  const getCart = (userId: string) => {
    return (
      store.carts.find((entry) => entry.userId === userId) ?? {
        userId,
        items: [],
      }
    );
  };

  router.get("/api/cart", async (req: Request, res: Response) => {
    const userId = resolveUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }
    if (await rejectBlockedUser(userId, res)) return;

    if (await isDatabaseReady()) {
      const cart = await prisma.cart.findUnique({
        where: { userId },
        include: { items: true },
      });

      if (!cart) {
        return res.json({
          cart: { id: null, userId, items: [] },
          totals: {
            subtotal: 0,
            discountTotal: 0,
            shipping: 0,
            tax: 0,
            total: 0,
          },
        });
      }

      const items = await Promise.all(
        cart.items.map(async (item: any) => {
          const product = await prisma.product.findUnique({
            where: { id: item.productId },
            select: { name: true, price: true },
          });

          return {
            id: item.id,
            productId: item.productId,
            name: product?.name ?? "Product",
            price: Number(product?.price ?? 0),
            quantity: item.quantity,
            lineTotal: Number(product?.price ?? 0) * item.quantity,
          };
        }),
      );

      const totals = calculateCartTotal(
        items.map((item) => ({
          id: item.productId,
          name: item.name,
          unitPrice: item.price,
          quantity: item.quantity,
        })),
        0,
        0.07,
      );

      return res.json({ cart: { id: cart.id, userId, items }, totals });
    }

    const cart = getCart(userId);
    const items = cart.items.map((item: any) => ({
      ...item,
      lineTotal: item.price * item.quantity,
    }));
    const totals = calculateCartTotal(
      items.map((item) => ({
        id: item.productId,
        name: item.name,
        unitPrice: item.price,
        quantity: item.quantity,
      })),
      0,
      0.07,
    );

    return res.json({ cart: { ...cart, items }, totals });
  });

  router.post("/api/cart", async (req: Request, res: Response) => {
    const userId = resolveUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }
    if (await rejectBlockedUser(userId, res)) return;

    const { productId, slug, name, price, quantity = 1 } = req.body ?? {};
    if (!productId) {
      return res.status(400).json({ error: "productId is required." });
    }

    if (await isDatabaseReady()) {
      const product =
        (await prisma.product.findUnique({
          where: { id: String(productId) },
          select: { id: true, name: true, price: true },
        })) ??
        (await prisma.product.findUnique({
          where: { slug: String(slug ?? productId) },
          select: { id: true, name: true, price: true },
        }));

      if (!product) {
        return res.status(404).json({ error: "Product not found." });
      }

      const cart = await prisma.cart.upsert({
        where: { userId },
        update: {},
        create: { userId },
      });

      const existing = await prisma.cartItem.findFirst({
        where: { cartId: cart.id, productId: product.id },
      });

      if (existing) {
        await prisma.cartItem.update({
          where: { id: existing.id },
          data: { quantity: existing.quantity + Number(quantity ?? 1) },
        });
      } else {
        await prisma.cartItem.create({
          data: {
            cartId: cart.id,
            productId: product.id,
            quantity: Number(quantity ?? 1),
          },
        });
      }
      await prisma.cart.update({
        where: { id: cart.id },
        data: { updatedAt: new Date() },
      });

      const currentItems = await prisma.cartItem.findMany({
        where: { cartId: cart.id },
      });

      const items = await Promise.all(
        currentItems.map(async (item: any) => {
          const itemProduct = await prisma.product.findUnique({
            where: { id: item.productId },
            select: { name: true, price: true },
          });

          return {
            id: item.id,
            productId: item.productId,
            name: itemProduct?.name ?? name ?? "Product",
            price: Number(itemProduct?.price ?? price ?? 0),
            quantity: item.quantity,
          };
        }),
      );

      return res.status(201).json({ cart: { id: cart.id, userId, items } });
    }

    const product =
      store.products.find(
        (entry) => entry.id === String(productId) || entry.slug === String(productId),
      ) ??
      (slug
        ? store.products.find((entry) => entry.slug === String(slug))
        : undefined);
    if (!product) {
      return res.status(404).json({ error: "Product not found." });
    }

    if (!name || !price) {
      return res
        .status(400)
        .json({ error: "productId, name, price, and quantity are required." });
    }

    const cart = getCart(userId);
    const existing = cart.items.find((item) => item.productId === product.id);
    if (existing) {
      existing.quantity += Number(quantity);
    } else {
      cart.items.push({
        productId: product.id,
        name: product.name,
        price: product.salePrice ?? product.price,
        quantity: Number(quantity),
        unitCost: product.unitCost,
      });
    }

    if (!store.carts.some((entry) => entry.userId === userId)) {
      store.carts.push(cart);
    }
    cart.updatedAt = new Date().toISOString();

    return res.status(201).json({ cart });
  });

  router.delete("/api/cart/:productId", async (req: Request, res: Response) => {
    const userId = resolveUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }
    if (await rejectBlockedUser(userId, res)) return;
    const productId = Array.isArray(req.params.productId)
      ? req.params.productId[0]
      : req.params.productId;

    if (await isDatabaseReady()) {
      const cart = await prisma.cart.findUnique({
        where: { userId },
        include: { items: true },
      });

      if (!cart) {
        return res.json({ cart: { id: null, userId, items: [] } });
      }

      const product = await prisma.product.findUnique({
        where: { id: productId ?? "" },
        select: { id: true },
      });

      if (product) {
        await prisma.cartItem.deleteMany({
          where: { cartId: cart.id, productId: product.id },
        });
        await prisma.cart.update({
          where: { id: cart.id },
          data: { updatedAt: new Date() },
        });
      }

      const updatedCart = await prisma.cart.findUnique({
        where: { userId },
        include: { items: true },
      });

      return res.json({
        cart: {
          id: updatedCart?.id ?? null,
          userId,
          items: updatedCart?.items ?? [],
        },
      });
    }

    const cart = getCart(userId);
    cart.items = cart.items.filter((item) => item.productId !== productId);
    cart.updatedAt = new Date().toISOString();
    if (!store.carts.some((entry) => entry.userId === userId)) {
      store.carts.push(cart);
    }
    return res.json({ cart });
  });
};

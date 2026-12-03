import type { Request, Response, Router } from "express";
import {
  calculateCartTotal,
  calculatePreOrderInstallments,
  createOrderNumber,
  validateCoupon,
} from "../lib/marketplace.js";
import { prisma } from "../lib/prisma.js";
import { isDatabaseReady, type Store } from "../lib/store.js";
import { parseAddress } from "../lib/address.js";
import { isPlatformAdmin, toPublicRole } from "../lib/roles.js";

const resolveUserId = (req: Request) =>
  (Array.isArray(req.headers["x-user-id"])
    ? req.headers["x-user-id"][0]
    : req.headers["x-user-id"]) ?? "";

const ORDER_CANCELLATION_WINDOW_MS = 24 * 60 * 60 * 1000;

const isCancellationWindowOpen = (
  createdAt: Date | string,
  now = Date.now(),
) => {
  const createdAtMs =
    createdAt instanceof Date ? createdAt.getTime() : Date.parse(createdAt);
  return (
    Number.isFinite(createdAtMs) &&
    createdAtMs <= now &&
    now < createdAtMs + ORDER_CANCELLATION_WINDOW_MS
  );
};

type UserResolution =
  | {
      kind: "found";
      user: { id: string; name: string; email: string; role: "customer" | "super_admin" | "store_admin" };
    }
  | { kind: "missing" }
  | { kind: "blocked" }
  | { kind: "unavailable" };

const resolveUser = async (
  req: Request,
  store: Store,
): Promise<UserResolution> => {
  if (req.user) return { kind: "found", user: req.user };

  const userId = resolveUserId(req);
  if (!userId) return { kind: "missing" };

  if (process.env.DATABASE_URL) {
    if (!(await isDatabaseReady())) return { kind: "unavailable" };

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return { kind: "missing" };
    if (user.blocked) return { kind: "blocked" };
    return {
      kind: "found",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: toPublicRole(user.role),
      },
    };
  }

  const user = store.users.find((entry) => entry.id === userId);
  if (user?.blocked) return { kind: "blocked" };
  return user ? { kind: "found", user } : { kind: "missing" };
};

const respondToUnresolvedUser = (
  resolution: Exclude<UserResolution, { kind: "found" }>,
  res: Response,
) => {
  if (resolution.kind === "unavailable") {
    return res.status(503).json({ error: "Could not verify your account. Please try again." });
  }
  if (resolution.kind === "blocked") {
    return res.status(403).json({ error: "This account has been blocked. Contact support for assistance." });
  }
  return res.status(401).json({ error: "Authentication required" });
};

export const registerCheckoutRoutes = (router: Router, store: Store) => {
  router.get("/api/orders", async (req: Request, res: Response) => {
    const userId = resolveUserId(req);
    const resolution = await resolveUser(req, store);
    if (resolution.kind !== "found") return respondToUnresolvedUser(resolution, res);
    const { user } = resolution;

    if (await isDatabaseReady()) {
      const orders =
        isPlatformAdmin(user.role)
          ? await prisma.order.findMany({
              include: { items: true },
              orderBy: { createdAt: "desc" },
            })
          : await prisma.order.findMany({
              where: { userId },
              include: { items: true },
              orderBy: { createdAt: "desc" },
            });
      const productIds = [...new Set(orders.flatMap((order) => order.items.map((item) => item.productId)))];
      const products = await prisma.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, images: { select: { url: true, isPrimary: true } } },
      });
      const productImages = new Map(
        products.map((product) => [
          product.id,
          product.images.find((image) => image.isPrimary)?.url ?? product.images[0]?.url ?? null,
        ]),
      );

      return res.json({
        orders: orders.map((order: any) => ({
          id: order.id,
          orderNumber: order.orderNumber,
          userId: order.userId,
          createdAt: order.createdAt,
          items: order.items.map((item: any) => ({
            ...item,
            image: productImages.get(item.productId) ?? null,
          })),
          subtotal: Number(order.subtotal),
          shipping: Number(order.shipping),
          tax: Number(order.tax),
          total: Number(order.total),
          upfrontAmount: Number(order.upfrontAmount),
          amountPaid: Number(order.amountPaid),
          deliveryBalance: Number(order.deliveryBalance),
          status: order.status,
          isPreOrder: Boolean(order.isPreOrder),
          paymentStatus: order.paymentStatus,
          paymentMethod: order.paymentMethod,
          shippingAddress: order.shippingAddress ?? null,
        })),
      });
    }

    const orders =
      isPlatformAdmin(user.role)
        ? store.orders
        : store.orders.filter((entry) => entry.userId === userId);

    return res.json({
      orders: orders.map((order) => ({
        ...order,
        items: order.items.map((item) => ({
          ...item,
          image: store.products.find((product) => product.id === item.productId)?.image ?? null,
        })),
      })),
    });
  });

  router.post("/api/orders/:id/cancel", async (req: Request, res: Response) => {
    const resolution = await resolveUser(req, store);
    if (resolution.kind !== "found") return respondToUnresolvedUser(resolution, res);
    const { user } = resolution;
    const orderId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    if (await isDatabaseReady()) {
      const result = await prisma.$transaction(async (tx) => {
        const order = await tx.order.findFirst({
          where: { id: orderId, userId: user.id },
          include: { shipments: { select: { status: true } } },
        });
        if (!order) return { kind: "missing" as const };

        const shipped =
          order.status === "SHIPPED" ||
          order.status === "DELIVERED" ||
          order.shipments.some((shipment) =>
            ["shipped", "delivered"].includes(shipment.status.toLowerCase()),
          );
        if (shipped) return { kind: "shipped" as const };
        if (order.status === "CANCELLED") return { kind: "cancelled" as const };
        if (!["PENDING", "FAILED"].includes(order.paymentStatus)) {
          return { kind: "paid" as const };
        }
        if (!["PENDING", "PROCESSING"].includes(order.status)) {
          return { kind: "not-eligible" as const };
        }
        if (!isCancellationWindowOpen(order.createdAt)) {
          return { kind: "expired" as const };
        }

        const cancellationCutoff = new Date(
          Date.now() - ORDER_CANCELLATION_WINDOW_MS,
        );
        const updated = await tx.order.updateMany({
          where: {
            id: order.id,
            userId: user.id,
            status: { in: ["PENDING", "PROCESSING"] },
            paymentStatus: { in: ["PENDING", "FAILED"] },
            createdAt: { gt: cancellationCutoff },
          },
          data: { status: "CANCELLED" },
        });
        if (updated.count === 1) return { kind: "success" as const };
        return isCancellationWindowOpen(order.createdAt)
          ? { kind: "not-eligible" as const }
          : { kind: "expired" as const };
      }, { isolationLevel: "Serializable" });

      if (result.kind === "missing") return res.status(404).json({ error: "Order not found." });
      if (result.kind === "shipped") return res.status(409).json({ error: "Orders cannot be cancelled after they have shipped." });
      if (result.kind === "cancelled") return res.status(409).json({ error: "This order has already been cancelled." });
      if (result.kind === "paid") return res.status(409).json({ error: "Only unpaid orders can be cancelled. Contact support about a refund." });
      if (result.kind === "expired") return res.status(409).json({ error: "The 24-hour cancellation window has expired." });
      if (result.kind === "not-eligible") return res.status(409).json({ error: "This order can no longer be cancelled." });
      return res.json({ success: true, status: "CANCELLED" });
    }

    const order = store.orders.find(
      (entry) => entry.id === orderId && entry.userId === user.id,
    );
    if (!order) return res.status(404).json({ error: "Order not found." });
    const shipment = store.shipments.find((entry) => entry.orderId === order.id);
    if (
      order.status === "shipped" ||
      order.status === "delivered" ||
      ["shipped", "delivered"].includes(shipment?.status.toLowerCase() ?? "")
    ) {
      return res.status(409).json({ error: "Orders cannot be cancelled after they have shipped." });
    }
    if (order.status === "cancelled") {
      return res.status(409).json({ error: "This order has already been cancelled." });
    }
    if (!["pending", "failed"].includes(order.paymentStatus)) {
      return res.status(409).json({ error: "Only unpaid orders can be cancelled. Contact support about a refund." });
    }
    if (!["pending", "processing"].includes(order.status)) {
      return res.status(409).json({ error: "This order can no longer be cancelled." });
    }
    if (!isCancellationWindowOpen(order.createdAt)) {
      return res.status(409).json({
        error: "The 24-hour cancellation window has expired.",
      });
    }

    order.status = "cancelled";
    return res.json({ success: true, status: "cancelled" });
  });

  router.post("/api/checkout", async (req: Request, res: Response) => {
    const userId = resolveUserId(req);
    const resolution = await resolveUser(req, store);
    if (resolution.kind !== "found") return respondToUnresolvedUser(resolution, res);
    const { user } = resolution;

    const parsed = parseAddress(req.body?.address);
    if (!parsed.ok) {
      return res
        .status(400)
        .json({ error: "Please check your delivery address.", errors: parsed.errors });
    }
    const shippingAddress = parsed.address;
    const paymentMethod = req.body?.paymentMethod ?? "PAY_BEFORE_DELIVERY";
    if (
      paymentMethod !== "PAY_BEFORE_DELIVERY" &&
      paymentMethod !== "PAY_ON_DELIVERY"
    ) {
      return res.status(400).json({ error: "Choose a valid payment method." });
    }

    if (await isDatabaseReady()) {
      const cart = await prisma.cart.findUnique({
        where: { userId },
        include: { items: true },
      });

      if (!cart || cart.items.length === 0) {
        return res.status(400).json({ error: "Cart is empty." });
      }

      const lineItems = await Promise.all(
        cart.items.map(async (item: any) => {
          const product = await prisma.product.findUnique({
            where: { id: item.productId },
            select: {
              name: true,
              price: true,
              unitCost: true,
              storeId: true,
              isPreOrder: true,
            },
          });

          return {
            id: item.productId,
            name: product?.name ?? "Product",
            unitPrice: Number(product?.price ?? 0),
            unitCost: product?.unitCost === null || product?.unitCost === undefined
              ? null
              : Number(product.unitCost),
            quantity: item.quantity,
            storeId: product?.storeId ?? null,
            isPreOrder: Boolean(product?.isPreOrder),
          };
        }),
      );

      const couponBody = req.body?.coupon ?? null;
      const couponResult = couponBody
        ? validateCoupon(
            {
              code: String(couponBody.code),
              type: couponBody.type === "fixed" ? "fixed" : "percentage",
              value: Number(couponBody.value ?? 0),
              minOrderValue: Number(couponBody.minOrderValue ?? 0),
              maxDiscount: Number(couponBody.maxDiscount ?? 0),
              expiresAt: couponBody.expiresAt
                ? new Date(couponBody.expiresAt)
                : undefined,
            },
            lineItems.reduce(
              (sum, item) => sum + item.unitPrice * item.quantity,
              0,
            ),
          )
        : { valid: false, discount: 0 };

      const totals = calculateCartTotal(lineItems, 3500, 0.07);
      const totalAfterCoupon = Math.max(
        totals.total - (couponResult.valid ? couponResult.discount : 0),
        0,
      );
      const discount = couponResult.valid ? couponResult.discount : 0;
      const preOrderSubtotal = lineItems.reduce(
        (sum, item) =>
          sum + (item.isPreOrder ? item.unitPrice * item.quantity : 0),
        0,
      );
      const isPreOrder = lineItems.some((item) => item.isPreOrder);
      if (isPreOrder && paymentMethod === "PAY_ON_DELIVERY") {
        return res.status(409).json({
          error: "Pre-order items require the first installment to be paid at checkout.",
        });
      }
      const installments = calculatePreOrderInstallments({
        total: totalAfterCoupon,
        subtotal: lineItems.reduce(
          (sum, item) => sum + item.unitPrice * item.quantity,
          0,
        ),
        preOrderSubtotal,
        discount,
      });

      const order = await prisma.order.create({
        data: {
          userId,
          orderNumber: createOrderNumber("MH"),
          subtotal: Number(totals.subtotal),
          shipping: Number(totals.shipping),
          discount: Number(discount),
          tax: Number(totals.tax),
          total: Number(totalAfterCoupon),
          upfrontAmount: isPreOrder
            ? installments.upfrontAmount
            : paymentMethod === "PAY_ON_DELIVERY"
              ? 0
              : totalAfterCoupon,
          amountPaid: 0,
          deliveryBalance: isPreOrder ? installments.deliveryBalance : 0,
          status: "PENDING",
          paymentStatus: "PENDING",
          paymentMethod,
          shippingAddress,
          isPreOrder,
          items: {
            create: lineItems.map((item: any) => ({
              productId: item.id,
              productName: item.name,
              sku: item.id,
              quantity: item.quantity,
              unitPrice: Number(item.unitPrice),
              totalPrice: Number(item.unitPrice * item.quantity),
              isPreOrder: item.isPreOrder,
              unitCost: item.unitCost,
              storeId: item.storeId,
            })),
          },
        },
      });

      const storeIds = [...new Set(lineItems.flatMap((item) => item.storeId ? [item.storeId] : []))];
      if (storeIds.length) {
        await prisma.storeOrder.createMany({
          data: storeIds.map((storeId) => ({ orderId: order.id, storeId })),
          skipDuplicates: true,
        });
      }
      const cartReminderId = typeof req.body?.cartReminderId === "string"
        ? req.body.cartReminderId.slice(0, 120)
        : "";
      if (cartReminderId) {
        await prisma.cartReminder.updateMany({
          where: {
            id: cartReminderId,
            userId,
            sentAt: { not: null },
            recoveredAt: null,
          },
          data: { recoveredAt: new Date() },
        });
      }
      await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
      await prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });

      return res.status(201).json({
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          userId: order.userId,
          subtotal: Number(order.subtotal),
          shipping: Number(order.shipping),
          tax: Number(order.tax),
          total: Number(order.total),
          upfrontAmount: Number(order.upfrontAmount),
          amountPaid: Number(order.amountPaid),
          deliveryBalance: Number(order.deliveryBalance),
          status: order.status,
          paymentStatus: order.paymentStatus,
          paymentMethod: order.paymentMethod,
          shippingAddress,
        },
      });
    }

    const cart = store.carts.find((entry) => entry.userId === userId) ?? {
      userId,
      items: [],
    };
    if (!cart.items.length) {
      return res.status(400).json({ error: "Cart is empty." });
    }

    const couponBody = req.body?.coupon ?? null;
    const couponResult = couponBody
      ? validateCoupon(
          {
            code: String(couponBody.code),
            type: couponBody.type === "fixed" ? "fixed" : "percentage",
            value: Number(couponBody.value ?? 0),
            minOrderValue: Number(couponBody.minOrderValue ?? 0),
            maxDiscount: Number(couponBody.maxDiscount ?? 0),
            expiresAt: couponBody.expiresAt
              ? new Date(couponBody.expiresAt)
              : undefined,
          },
          cart.items.reduce(
            (sum: number, item: any) => sum + item.price * item.quantity,
            0,
          ),
        )
      : { valid: false, discount: 0 };

    const checkoutItems = cart.items.map((item) => {
      const product = store.products.find((entry) => entry.id === item.productId);
      return {
        id: item.productId,
        name: item.name,
        unitPrice: item.price,
        quantity: item.quantity,
        isPreOrder: Boolean(product?.isPreOrder),
        unitCost: product?.unitCost ?? null,
        storeId: product?.storeId ?? null,
      };
    });
    const totals = calculateCartTotal(
      checkoutItems,
      3500,
      0.07,
    );

    const totalAfterCoupon = Math.max(
      totals.total - (couponResult.valid ? couponResult.discount : 0),
      0,
    );
    const discount = couponResult.valid ? couponResult.discount : 0;
    const preOrderSubtotal = checkoutItems.reduce(
      (sum, item) =>
        sum + (item.isPreOrder ? item.unitPrice * item.quantity : 0),
      0,
    );
    const isPreOrder = checkoutItems.some((item) => item.isPreOrder);
    if (isPreOrder && paymentMethod === "PAY_ON_DELIVERY") {
      return res.status(409).json({
        error: "Pre-order items require the first installment to be paid at checkout.",
      });
    }
    const installments = calculatePreOrderInstallments({
      total: totalAfterCoupon,
      subtotal: checkoutItems.reduce(
        (sum, item) => sum + item.unitPrice * item.quantity,
        0,
      ),
      preOrderSubtotal,
      discount,
    });
    const storeIds = [...new Set(checkoutItems.flatMap((item) =>
      item.storeId ? [item.storeId] : [],
    ))];
    const order: Store["orders"][number] = {
      id: `order-${Date.now()}`,
      orderNumber: createOrderNumber("MH"),
      userId: user.id,
      createdAt: new Date().toISOString(),
      items: checkoutItems.map((item, index) => ({
        id: `order-${Date.now()}-item-${index}`,
        productId: item.id,
        name: item.name,
        price: item.unitPrice,
        quantity: item.quantity,
        isPreOrder: item.isPreOrder,
        unitCost: item.unitCost,
      })),
      subtotal: totals.subtotal,
      shipping: totals.shipping,
      discount,
      tax: totals.tax,
      total: totalAfterCoupon,
      upfrontAmount: isPreOrder
        ? installments.upfrontAmount
        : paymentMethod === "PAY_ON_DELIVERY"
          ? 0
          : totalAfterCoupon,
      amountPaid: 0,
      deliveryBalance: isPreOrder ? installments.deliveryBalance : 0,
      status: "pending",
      isPreOrder,
      paymentStatus: "pending",
      paymentMethod,
      shippingAddress,
    };

    store.orders.push(order);
    const cartReminderId = typeof req.body?.cartReminderId === "string"
      ? req.body.cartReminderId
      : "";
    const reminder = store.cartReminders.find((entry) =>
      entry.id === cartReminderId &&
      entry.userId === user.id &&
      Boolean(entry.sentAt) &&
      !entry.recoveredAt,
    );
    if (reminder) reminder.recoveredAt = new Date().toISOString();
    const now = new Date().toISOString();
    for (const storeId of storeIds) {
      store.storeOrders.push({
        id: `store-order-${Date.now()}-${storeId}`,
        orderId: order.id,
        storeId,
        status: "pending",
        trackingNo: null,
        createdAt: now,
        updatedAt: now,
      });
    }
    cart.items = [];

    return res.status(201).json({ order });
  });
};

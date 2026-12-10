import type { Request, Response, Router } from "express";
import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { isDatabaseReady, toSlug, type Store } from "../lib/store.js";
import { isUploadedImageUrl, saveUploadedImage } from "../lib/uploads.js";
import { isPlatformAdmin, toPublicRole } from "../lib/roles.js";
import { parseDateOnly, toDateOnly } from "../lib/date-only.js";
import {
  removeAdvertMedia,
  saveAdvertMedia,
} from "../lib/advert-media-uploads.js";

type OrderStatusValue =
  | "PENDING"
  | "PAID"
  | "PROCESSING"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED"
  | "REFUNDED";

const MAX_VIDEO_ADVERTS = 4;
const VIDEO_ADVERT_LIMIT_ERROR = "You can have no more than 4 video adverts.";

const UNKNOWN_UPLOAD_ERROR =
  "Cloudinary returned an unexpected upload error. Check the backend terminal for details.";

const getUploadErrorMessage = (error: unknown): string => {
  const getMessage = (value: unknown): string | undefined => {
    if (typeof value === "string" && value.trim()) return value;
    if (
      typeof value === "object" &&
      value !== null &&
      "message" in value &&
      typeof value.message === "string" &&
      value.message.trim()
    ) {
      return value.message;
    }
    return undefined;
  };
  const message = getMessage(error);
  if (message) return message;
  if (typeof error === "object" && error !== null && "error" in error) {
    const nestedMessage = getMessage(error.error);
    if (nestedMessage) return nestedMessage;
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "http_code" in error &&
    (typeof error.http_code === "number" ||
      typeof error.http_code === "string")
  ) {
    return `Cloudinary rejected the upload (HTTP ${error.http_code}).`;
  }
  return UNKNOWN_UPLOAD_ERROR;
};

const isSerializationConflict = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === "P2034";

const toOrderStatus = (value: string): OrderStatusValue => {
  const normalized = String(value ?? "").toUpperCase();
  if (
    [
      "PENDING",
      "PAID",
      "PROCESSING",
      "SHIPPED",
      "DELIVERED",
      "CANCELLED",
      "REFUNDED",
    ].includes(normalized)
  ) {
    return normalized as OrderStatusValue;
  }

  return "PENDING";
};

const mapProduct = (product: any) => ({
  id: product.id,
  name: product.name,
  slug: product.slug,
  description: product.description,
  shortDescription: product.shortDescription?.trim() || product.description,
  category: product.category?.slug ?? product.category ?? "",
  price: Number(product.originalPrice ?? product.price),
  salePrice: product.originalPrice ? Number(product.price) : undefined,
  unitCost: product.unitCost == null ? null : Number(product.unitCost),
  stock: product.stock ?? 0,
  isPreOrder: Boolean(product.isPreOrder),
  preOrderAvailableAt: toDateOnly(product.preOrderAvailableAt),
  colors: product.colors ?? [],
  sizes:
    product.variants?.map((variant: any) => variant.name) ??
    product.sizes ??
    [],
  featured: Boolean(product.featured),
  showInPickedForToday: Boolean(product.showInPickedForToday),
  showInDealsWorthGrabbing: Boolean(product.showInDealsWorthGrabbing),
  published: Boolean(product.published),
  image: product.images?.find((image: any) => image.isPrimary)?.url ?? product.image ?? "",
  images: product.images?.length
    ? product.images
        .slice()
        .sort(
          (a: any, b: any) =>
            Number(b.isPrimary) - Number(a.isPrimary) ||
            new Date(a.createdAt ?? 0).getTime() -
              new Date(b.createdAt ?? 0).getTime(),
        )
        .map((image: any) => image.url)
    : product.image
      ? [product.image]
      : [],
});

const adminProductImages = (body: any): string[] | undefined | null => {
  if (body?.images !== undefined) {
    return Array.isArray(body.images) &&
      body.images.length > 0 &&
      body.images.length <= 4 &&
      body.images.every(isUploadedImageUrl)
      ? body.images
      : null;
  }
  if (body?.image !== undefined) {
    return isUploadedImageUrl(body.image) ? [body.image] : null;
  }
  return undefined;
};

const parseProductValues = (value: unknown): string[] | null => {
  if (
    !Array.isArray(value) ||
    value.length > 20 ||
    value.some(
      (size) =>
        typeof size !== "string" ||
        !size.trim() ||
        size.trim().length > 32,
    )
  ) {
    return null;
  }

  const sizes = value.map((size: string) => size.trim());
  return new Set(sizes.map((size) => size.toLowerCase())).size === sizes.length
    ? sizes
    : null;
};

const isAdminRequest = async (req: Request, store: Store) => {
  const userId = String(req.headers["x-user-id"] ?? "");
  const user =
    req.user ?? store.users.find((entry) => entry.id === userId);
  if (isPlatformAdmin(user?.role)) return true;
  if (!userId || !(await isDatabaseReady())) return false;
  const databaseUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  return databaseUser?.role === "SUPER_ADMIN";
};

const isHttpUrl = (value: string) => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname);
  } catch {
    return false;
  }
};

type SocialLinks = {
  facebookUrl: string;
  youtubeUrl: string;
  tiktokUrl: string;
  instagramUrl: string;
  twitterUrl: string;
};

const emptySocialLinks: SocialLinks = {
  facebookUrl: "",
  youtubeUrl: "",
  tiktokUrl: "",
  instagramUrl: "",
  twitterUrl: "",
};

const getSocialLinks = async (): Promise<SocialLinks> => {
  const rows = await prisma.$queryRaw<SocialLinks[]>`
    SELECT "facebookUrl", "youtubeUrl", "tiktokUrl", "instagramUrl", "twitterUrl"
    FROM "StoreSetting"
    WHERE "id" = ${"store-default"}
    LIMIT 1
  `;
  return rows[0] ?? emptySocialLinks;
};

export const registerAdminRoutes = (router: Router, store: Store) => {
  router.get("/api/adverts", async (_req: Request, res: Response) => {
    if (await isDatabaseReady()) {
      const adverts = await prisma.advertMedia.findMany({
        orderBy: { createdAt: "desc" },
      });
      return res.json({ adverts });
    }
    return res.json({
      adverts: [...store.advertMedia].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    });
  });

  router.get("/api/admin/adverts", async (req: Request, res: Response) => {
    if (!(await isAdminRequest(req, store))) {
      return res.status(403).json({ error: "Administrator access required" });
    }
    if (await isDatabaseReady()) {
      const adverts = await prisma.advertMedia.findMany({
        orderBy: { createdAt: "desc" },
      });
      return res.json({ adverts });
    }
    return res.json({
      adverts: [...store.advertMedia].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    });
  });

  router.post("/api/admin/adverts", async (req: Request, res: Response) => {
    if (!(await isAdminRequest(req, store))) {
      return res.status(403).json({ error: "Administrator access required" });
    }
    const title =
      typeof req.body?.title === "string" ? req.body.title.trim() : "";
    const description =
      typeof req.body?.description === "string"
        ? req.body.description.trim()
        : "";
    if (title.length > 120) {
      return res
        .status(400)
        .json({ error: "Title must be 120 characters or fewer." });
    }
    if (description.length > 1000) {
      return res
        .status(400)
        .json({ error: "Description must be 1000 characters or fewer." });
    }
    const isVideoUpload =
      typeof req.body?.media === "string" &&
      req.body.media.startsWith("data:video/");
    if (isVideoUpload && !title) {
      return res.status(400).json({ error: "Video title is required." });
    }
    if (isVideoUpload && !description) {
      return res.status(400).json({ error: "Video description is required." });
    }

    let media: Awaited<ReturnType<typeof saveAdvertMedia>>;
    try {
      media = await saveAdvertMedia(req.body?.media);
    } catch (error) {
      const message = getUploadErrorMessage(error);
      if (message === UNKNOWN_UPLOAD_ERROR) {
        console.error("[Adverts] Unrecognized media upload failure:", {
          type: typeof error,
          name:
            typeof error === "object" &&
            error !== null &&
            "name" in error &&
            typeof error.name === "string"
              ? error.name
              : undefined,
          fields:
            typeof error === "object" && error !== null
              ? Object.keys(error)
              : undefined,
        });
      }
      return res.status(400).json({
        error: message,
      });
    }

    try {
      if (await isDatabaseReady()) {
        if (media.mediaType === "video") {
          const advert = await prisma.$transaction(
            async (transaction) => {
              const videoCount = await transaction.advertMedia.count({
                where: { mediaType: "video" },
              });
              if (videoCount >= MAX_VIDEO_ADVERTS) return null;
              return transaction.advertMedia.create({
                data: { title, description, ...media },
              });
            },
            { isolationLevel: "Serializable" },
          );
          if (!advert) {
            await removeAdvertMedia(media.url, media.mediaType);
            return res.status(409).json({ error: VIDEO_ADVERT_LIMIT_ERROR });
          }
          return res.status(201).json({ advert });
        }
        const advert = await prisma.advertMedia.create({
          data: { title, description, ...media },
        });
        return res.status(201).json({ advert });
      }
      if (
        media.mediaType === "video" &&
        store.advertMedia.filter((advert) => advert.mediaType === "video")
          .length >= MAX_VIDEO_ADVERTS
      ) {
        await removeAdvertMedia(media.url, media.mediaType);
        return res.status(409).json({ error: VIDEO_ADVERT_LIMIT_ERROR });
      }
      const advert = {
        id: randomUUID(),
        title,
        description,
        ...media,
        createdAt: new Date().toISOString(),
      };
      store.advertMedia.unshift(advert);
      return res.status(201).json({ advert });
    } catch (error) {
      await removeAdvertMedia(media.url, media.mediaType);
      if (isSerializationConflict(error)) {
        return res.status(409).json({ error: VIDEO_ADVERT_LIMIT_ERROR });
      }
      throw error;
    }
  });

  router.delete(
    "/api/admin/adverts/:id",
    async (req: Request, res: Response) => {
      if (!(await isAdminRequest(req, store))) {
        return res.status(403).json({ error: "Administrator access required" });
      }
      const advertId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      if (await isDatabaseReady()) {
        const advert = await prisma.advertMedia.findUnique({
          where: { id: advertId },
        });
        if (!advert)
          return res.status(404).json({ error: "Advert not found." });
        await prisma.advertMedia.delete({ where: { id: advertId } });
        await removeAdvertMedia(
          advert.url,
          advert.mediaType === "video" ? "video" : "image",
        );
        return res.json({ ok: true });
      }
      const index = store.advertMedia.findIndex(
        (advert) => advert.id === advertId,
      );
      if (index < 0)
        return res.status(404).json({ error: "Advert not found." });
      const [advert] = store.advertMedia.splice(index, 1);
      await removeAdvertMedia(advert!.url, advert!.mediaType);
      return res.json({ ok: true });
    },
  );

  router.get("/api/contact", async (req: Request, res: Response) => {
    const storeSlug =
      typeof req.query.storeSlug === "string" ? req.query.storeSlug : "";
    if (storeSlug) {
      if (await isDatabaseReady()) {
        try {
          const [sellerStore, socialLinks] = await Promise.all([
            prisma.store.findUnique({
              where: { slug: storeSlug },
              select: { contactEmail: true, contactPhone: true },
            }),
            getSocialLinks(),
          ]);
          if (!sellerStore)
            return res.status(404).json({ error: "Store not found." });
          return res.json({
            email: sellerStore.contactEmail,
            phone: sellerStore.contactPhone,
            ...socialLinks,
          });
        } catch (error) {
          console.error("[Contact] Database query failed:", error);
        }
      }

      const sellerStore = store.stores.find(
        (entry) => entry.slug === storeSlug,
      );
      if (!sellerStore)
        return res.status(404).json({ error: "Store not found." });
      return res.json({
        email: sellerStore.contactEmail,
        phone: sellerStore.contactPhone,
        facebookUrl: store.contactSettings.facebookUrl,
        youtubeUrl: store.contactSettings.youtubeUrl,
        tiktokUrl: store.contactSettings.tiktokUrl,
        instagramUrl: store.contactSettings.instagramUrl,
        twitterUrl: store.contactSettings.twitterUrl,
      });
    }

    if (await isDatabaseReady()) {
      try {
        const [settings, socialLinks] = await Promise.all([
          prisma.storeSetting.findUnique({
            where: { id: "store-default" },
            select: { contactEmail: true, contactPhone: true },
          }),
          getSocialLinks(),
        ]);
        return res.json({
          email: settings?.contactEmail ?? "",
          phone: settings?.contactPhone ?? "",
          ...socialLinks,
        });
      } catch (error) {
        console.error("[Contact] Database query failed:", error);
      }
    }

    return res.json(store.contactSettings);
  });

  router.put("/api/admin/contact", async (req: Request, res: Response) => {
    if (!(await isAdminRequest(req, store))) {
      return res.status(403).json({ error: "Administrator access required" });
    }

    const email =
      typeof req.body?.email === "string" ? req.body.email.trim() : "";
    const phone =
      typeof req.body?.phone === "string" ? req.body.phone.trim() : "";
    const socialUrls = {
      facebookUrl:
        typeof req.body?.facebookUrl === "string"
          ? req.body.facebookUrl.trim()
          : "",
      youtubeUrl:
        typeof req.body?.youtubeUrl === "string"
          ? req.body.youtubeUrl.trim()
          : "",
      tiktokUrl:
        typeof req.body?.tiktokUrl === "string"
          ? req.body.tiktokUrl.trim()
          : "",
      instagramUrl:
        typeof req.body?.instagramUrl === "string"
          ? req.body.instagramUrl.trim()
          : "",
      twitterUrl:
        typeof req.body?.twitterUrl === "string"
          ? req.body.twitterUrl.trim()
          : "",
    };
    const socialUrlFields = Object.keys(socialUrls);
    const invalidSocialUrl =
      socialUrlFields.some(
        (field) =>
          req.body?.[field] !== undefined &&
          typeof req.body[field] !== "string",
      ) ||
      Object.values(socialUrls).some(
        (url) => url.length > 2048 || !isHttpUrl(url),
      );
    if (
      email.length > 254 ||
      phone.length > 40 ||
      (email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
      invalidSocialUrl
    ) {
      return res.status(400).json({
        error:
          "Enter a valid contact email, phone number up to 40 characters, and social links using http or https.",
      });
    }

    if (await isDatabaseReady()) {
      await prisma.$transaction(async (tx) => {
        await tx.storeSetting.upsert({
          where: { id: "store-default" },
          update: { contactEmail: email, contactPhone: phone },
          create: {
            id: "store-default",
            storeName: "ShopNest Nigeria",
            contactEmail: email,
            contactPhone: phone,
          },
        });
        await tx.$executeRaw`
          UPDATE "StoreSetting"
          SET "facebookUrl" = ${socialUrls.facebookUrl},
              "youtubeUrl" = ${socialUrls.youtubeUrl},
              "tiktokUrl" = ${socialUrls.tiktokUrl},
              "instagramUrl" = ${socialUrls.instagramUrl},
              "twitterUrl" = ${socialUrls.twitterUrl}
          WHERE "id" = ${"store-default"}
        `;
      });
      return res.json({
        email,
        phone,
        ...socialUrls,
      });
    }

    store.contactSettings = { email, phone, ...socialUrls };
    return res.json(store.contactSettings);
  });

  router.get("/api/admin/overview", async (req: Request, res: Response) => {
    if (!(await isAdminRequest(req, store))) {
      return res.status(403).json({ error: "Administrator access required" });
    }

    if (await isDatabaseReady()) {
      const [sales, orders, customers, products, lowStock] = await Promise.all([
        prisma.order.aggregate({
          where: { status: "DELIVERED" },
          _sum: { total: true },
        }),
        prisma.order.count(),
        prisma.user.count({ where: { role: "CUSTOMER" } }),
        prisma.product.count(),
        prisma.product.count({ where: { stock: { gt: 0, lte: 10 } } }),
      ]);

      return res.json({
        totalSales: Number(sales._sum.total ?? 0),
        totalOrders: orders,
        totalCustomers: customers,
        totalProducts: products,
        lowStock,
      });
    }

    return res.json({
      totalSales: store.orders.reduce(
        (sum, order) =>
          order.status === "delivered" ? sum + order.total : sum,
        0,
      ),
      totalOrders: store.orders.length,
      totalCustomers: store.users.filter((entry) => entry.role === "customer")
        .length,
      totalProducts: store.products.length,
      lowStock: store.products.filter(
        (product) => product.stock > 0 && product.stock <= 10,
      ).length,
    });
  });

  router.get("/api/admin/products", async (req: Request, res: Response) => {
    if (!(await isAdminRequest(req, store))) {
      return res.status(403).json({ error: "Administrator access required" });
    }

    if (await isDatabaseReady()) {
      const products = await prisma.product.findMany({
        include: { category: true, images: true, variants: true },
        orderBy: { createdAt: "desc" },
      });

      return res.json({ products: products.map(mapProduct) });
    }

    return res.json({
      products: store.products.map((product) => ({
        ...product,
        isPreOrder: Boolean(product.isPreOrder),
      })),
    });
  });

  router.get("/api/admin/orders", async (req: Request, res: Response) => {
    if (!(await isAdminRequest(req, store))) {
      return res.status(403).json({ error: "Administrator access required" });
    }

    if (await isDatabaseReady()) {
      const orders = await prisma.order.findMany({
        include: { items: true, user: { select: { name: true, email: true } }, shipments: true },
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
        orders: orders.map((order) => ({
          id: order.id,
          orderNumber: order.orderNumber,
          customerName: order.user.name,
          customerEmail: order.user.email,
          total: Number(order.total),
          upfrontAmount: Number(order.upfrontAmount),
          amountPaid: Number(order.amountPaid),
          deliveryBalance: Number(order.deliveryBalance),
          status: order.status,
          isPreOrder: Boolean(order.isPreOrder),
          paymentStatus: order.paymentStatus,
          paymentMethod: order.paymentMethod,
          createdAt: order.createdAt,
          items: order.items.map((item) => ({
            id: item.id,
            productId: item.productId,
            name: item.productName,
            quantity: item.quantity,
            unitCost: item.unitCost == null ? null : Number(item.unitCost),
            image: productImages.get(item.productId) ?? null,
          })),
          shippingAddress: order.shippingAddress,
          tracking: order.shipments[0]
            ? {
                status: order.shipments[0].status,
                trackingNo: order.shipments[0].trackingNo,
                updatedAt: order.shipments[0].updatedAt,
              }
            : null,
        })),
      });
    }

    return res.json({
      orders: store.orders.map((order) => {
        const customer = store.users.find((user) => user.id === order.userId);
        const shipment = store.shipments.find((entry) => entry.orderId === order.id);
        return {
          ...order,
          isPreOrder: Boolean(order.isPreOrder),
          customerName: customer?.name ?? "Customer",
          customerEmail: customer?.email ?? "",
          createdAt: order.createdAt,
          items: order.items.map((item) => ({
            ...item,
            image: store.products.find((product) => product.id === item.productId)?.image ?? null,
          })),
          tracking: shipment
            ? { status: shipment.status, trackingNo: shipment.trackingNo, updatedAt: shipment.updatedAt }
            : null,
        };
      }),
    });
  });

  router.patch(
    "/api/admin/orders/:id/pre-order",
    async (req: Request, res: Response) => {
      if (!(await isAdminRequest(req, store))) {
        return res.status(403).json({ error: "Administrator access required" });
      }
      if (typeof req.body?.isPreOrder !== "boolean") {
        return res.status(400).json({ error: "Pre-order must be true or false." });
      }

      const orderId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      if (await isDatabaseReady()) {
        if (!req.body.isPreOrder) {
          const existing = await prisma.order.findUnique({
            where: { id: orderId ?? "" },
            select: { id: true, paymentStatus: true, deliveryBalance: true },
          });
          if (!existing) return res.status(404).json({ error: "Order not found." });
          if (Number(existing.deliveryBalance) > 0) {
            return res.status(409).json({
              error: "An order with an active pre-order installment plan cannot be unmarked.",
            });
          }
        }
        const updated = await prisma.order.updateMany({
          where: { id: orderId ?? "" },
          data: { isPreOrder: req.body.isPreOrder },
        });
        if (updated.count !== 1) {
          return res.status(404).json({ error: "Order not found." });
        }
        return res.json({
          order: { id: orderId, isPreOrder: req.body.isPreOrder },
        });
      }

      const order = store.orders.find((entry) => entry.id === (orderId ?? ""));
      if (!order) {
        return res.status(404).json({ error: "Order not found." });
      }
      if (
        !req.body.isPreOrder &&
        order.deliveryBalance
      ) {
        return res.status(409).json({
          error: "An order with an active pre-order installment plan cannot be unmarked.",
        });
      }
      order.isPreOrder = req.body.isPreOrder;
      return res.json({ order });
    },
  );

  router.get("/api/admin/users", async (req: Request, res: Response) => {
    if (!(await isAdminRequest(req, store))) {
      return res.status(403).json({ error: "Administrator access required" });
    }

    if (await isDatabaseReady()) {
      const users = await prisma.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          blocked: true,
          avatarUrl: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      });
      return res.json({
        users: users.map((user) => ({
          ...user,
          role: toPublicRole(user.role),
        })),
      });
    }

    return res.json({
      users: store.users.map(({ id, name, email, role, blocked, avatarUrl }) => ({
        id,
        name,
        email,
        role,
        blocked: Boolean(blocked),
        avatarUrl: avatarUrl ?? null,
        createdAt: null,
      })),
    });

  });

  router.patch("/api/admin/users/:id/block", async (req: Request, res: Response) => {
    if (!(await isAdminRequest(req, store))) {
      return res.status(403).json({ error: "Administrator access required" });
    }

    if (typeof req.body?.blocked !== "boolean") {
      return res.status(400).json({ error: "Choose whether the account should be blocked." });
    }

    const userId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!userId || userId === String(req.headers["x-user-id"] ?? "")) {
      return res.status(400).json({ error: "You cannot block your own account." });
    }

    if (await isDatabaseReady()) {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) return res.status(404).json({ error: "User not found." });
      if (user.role === "SUPER_ADMIN") {
        return res.status(403).json({ error: "Administrator accounts cannot be blocked here." });
      }
      const updated = await prisma.user.update({
        where: { id: userId },
        data: { blocked: req.body.blocked },
        select: { id: true, blocked: true },
      });
      return res.json({ user: updated });
    }

    const user = store.users.find((entry) => entry.id === userId);
    if (!user) return res.status(404).json({ error: "User not found." });
    if (user.role === "super_admin") {
      return res.status(403).json({ error: "Administrator accounts cannot be blocked here." });
    }
    user.blocked = req.body.blocked;
    return res.json({ user: { id: user.id, blocked: user.blocked } });
  });

  router.delete("/api/admin/users/:id", async (req: Request, res: Response) => {
    if (!(await isAdminRequest(req, store))) {
      return res.status(403).json({ error: "Administrator access required" });
    }

    const userId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!userId || userId === String(req.headers["x-user-id"] ?? "")) {
      return res.status(400).json({ error: "You cannot delete your own account." });
    }

    if (await isDatabaseReady()) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, _count: { select: { orders: true } } },
      });
      if (!user) return res.status(404).json({ error: "User not found." });
      if (user.role === "SUPER_ADMIN") {
        return res.status(403).json({ error: "Administrator accounts cannot be deleted here." });
      }
      if (user.role === "STORE_ADMIN") {
        return res.status(409).json({ error: "Store-owner accounts cannot be deleted because they own store data. Block the account instead." });
      }
      if (user._count.orders > 0) {
        return res.status(409).json({ error: "Users with order history cannot be deleted. Block the account instead." });
      }
      await prisma.user.delete({ where: { id: userId } });
      return res.json({ success: true, id: userId });
    }

    const user = store.users.find((entry) => entry.id === userId);
    if (!user) return res.status(404).json({ error: "User not found." });
    if (user.role === "super_admin") {
      return res.status(403).json({ error: "Administrator accounts cannot be deleted here." });
    }
    if (user.role === "store_admin") {
      return res.status(409).json({ error: "Store-owner accounts cannot be deleted because they own store data. Block the account instead." });
    }
    if (store.orders.some((order) => order.userId === userId)) {
      return res.status(409).json({ error: "Users with order history cannot be deleted. Block the account instead." });
    }
    store.users = store.users.filter((entry) => entry.id !== userId);
    store.carts = store.carts.filter((entry) => entry.userId !== userId);
    return res.json({ success: true, id: userId });
  });

  router.get("/api/admin/categories", async (req: Request, res: Response) => {
    if (!(await isAdminRequest(req, store))) {
      return res.status(403).json({ error: "Administrator access required" });
    }

    if (await isDatabaseReady()) {
      const categories = await prisma.category.findMany({
        orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
      });

      return res.json({
        categories: categories.map((category: any) => ({
          id: category.id,
          name: category.name,
          slug: category.slug,
          description: category.description ?? "",
          imageUrl: category.imageUrl,
          active: category.active,
        })),
      });
    }

    return res.json({ categories: store.categories });
  });

  router.post("/api/admin/categories", async (req: Request, res: Response) => {
    if (!(await isAdminRequest(req, store))) {
      return res.status(403).json({ error: "Administrator access required" });
    }

    const name =
      typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const description =
      typeof req.body?.description === "string"
        ? req.body.description.trim()
        : "";
    const imageUrl =
      typeof req.body?.imageUrl === "string" ? req.body.imageUrl : undefined;
    const slug = toSlug(name);
    if (!name || !slug) {
      return res.status(400).json({ error: "Category name is required." });
    }
    if (imageUrl !== undefined && !isUploadedImageUrl(imageUrl)) {
      return res.status(400).json({ error: "Upload a valid category image first." });
    }

    if (await isDatabaseReady()) {
      const category = await prisma.category.upsert({
        where: { slug },
        update: {
          name,
          description,
          active: true,
          ...(imageUrl ? { imageUrl } : {}),
        },
        create: {
          name,
          slug,
          description,
          imageUrl: imageUrl ?? null,
          active: true,
        },
      });

      return res.status(201).json({
        category: {
          id: category.id,
          name: category.name,
          slug: category.slug,
          description: category.description ?? "",
          imageUrl: category.imageUrl,
          active: category.active,
        },
      });
    }

    const existing = store.categories.find((entry) => entry.slug === slug);
    if (existing) {
      existing.name = name;
      existing.description = description;
      existing.active = true;
      if (imageUrl !== undefined) existing.imageUrl = imageUrl;
      return res.status(201).json({ category: existing });
    }

    const category = {
      id: `cat-${Date.now()}`,
      name,
      slug,
      description,
      imageUrl: imageUrl ?? null,
      active: true,
    };

    store.categories.push(category);
    return res.status(201).json({ category });
  });

  router.patch(
    "/api/admin/categories/:id",
    async (req: Request, res: Response) => {
      if (!(await isAdminRequest(req, store))) {
        return res.status(403).json({ error: "Administrator access required" });
      }

      const categoryId = String(req.params.id ?? "");
      const name =
        typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const description =
        typeof req.body?.description === "string"
          ? req.body.description.trim()
          : "";
      const imageUrl =
        typeof req.body?.imageUrl === "string" ? req.body.imageUrl : undefined;
      const slug = toSlug(name);
      if (!name || !slug) {
        return res.status(400).json({ error: "Category name is required." });
      }
      if (imageUrl !== undefined && !isUploadedImageUrl(imageUrl)) {
        return res.status(400).json({ error: "Upload a valid category image first." });
      }

      if (await isDatabaseReady()) {
        const existing = await prisma.category.findUnique({
          where: { id: categoryId },
        });
        if (!existing) {
          return res.status(404).json({ error: "Category not found." });
        }

        const slugOwner = await prisma.category.findUnique({
          where: { slug },
          select: { id: true },
        });
        if (slugOwner && slugOwner.id !== categoryId) {
          return res.status(409).json({
            error: "A category with that name already exists.",
          });
        }

        const category = await prisma.category.update({
          where: { id: categoryId },
          data: {
            name,
            slug,
            description,
            ...(imageUrl !== undefined ? { imageUrl } : {}),
          },
        });
        return res.json({
          category: {
            id: category.id,
            name: category.name,
            slug: category.slug,
            description: category.description ?? "",
            imageUrl: category.imageUrl,
            active: category.active,
          },
        });
      }

      const existing = store.categories.find(
        (entry) => entry.id === categoryId,
      );
      if (!existing) {
        return res.status(404).json({ error: "Category not found." });
      }
      if (
        store.categories.some(
          (entry) => entry.slug === slug && entry.id !== categoryId,
        )
      ) {
        return res.status(409).json({
          error: "A category with that name already exists.",
        });
      }

      existing.name = name;
      existing.slug = slug;
      existing.description = description;
      if (imageUrl !== undefined) existing.imageUrl = imageUrl;
      return res.json({ category: existing });
    },
  );

  router.post("/api/admin/products", async (req: Request, res: Response) => {
    if (!(await isAdminRequest(req, store))) {
      return res.status(403).json({ error: "Administrator access required" });
    }

    const { name, description, price, category, stock } = req.body ?? {};
    const shortDescription =
      typeof req.body?.shortDescription === "string"
        ? req.body.shortDescription.trim()
        : "";
    const sizes = parseProductValues(req.body?.sizes ?? []);
    const colors = parseProductValues(req.body?.colors ?? []);
    if (
      typeof name !== "string" ||
      !name.trim() ||
      typeof description !== "string" ||
      !description.trim() ||
      typeof category !== "string" ||
      !category.trim() ||
      !Number.isFinite(Number(price)) ||
      Number(price) <= 0 ||
      !Number.isInteger(Number(stock)) ||
      Number(stock) < 0
    ) {
      return res.status(400).json({
        error: "Enter a name, description, category, positive price, and non-negative whole-number stock.",
      });
    }
    if (
      typeof req.body?.shortDescription !== "string" ||
      !req.body.shortDescription.trim() ||
      req.body.shortDescription.trim().length > 180
    ) {
      return res.status(400).json({
        error: "Enter a short product summary (up to 180 characters).",
      });
    }
    if (!sizes) {
      return res.status(400).json({
        error: "Enter up to 20 unique sizes or options, each no longer than 32 characters.",
      });
    }
    if (!colors) {
      return res.status(400).json({
        error: "Enter up to 20 unique colors, each no longer than 32 characters.",
      });
    }
    if (
      req.body.isPreOrder !== undefined &&
      typeof req.body.isPreOrder !== "boolean"
    ) {
      return res.status(400).json({ error: "Pre-order must be true or false." });
    }
    if (
      (req.body.showInPickedForToday !== undefined &&
        typeof req.body.showInPickedForToday !== "boolean") ||
      (req.body.showInDealsWorthGrabbing !== undefined &&
        typeof req.body.showInDealsWorthGrabbing !== "boolean")
    ) {
      return res.status(400).json({
        error: "Homepage product placements must be true or false.",
      });
    }
    const rawAvailabilityDate = req.body.preOrderAvailableAt;
    const preOrderAvailableAt =
      rawAvailabilityDate === null || rawAvailabilityDate === ""
        ? null
        : parseDateOnly(rawAvailabilityDate);
    if (
      rawAvailabilityDate !== undefined &&
      rawAvailabilityDate !== null &&
      rawAvailabilityDate !== "" &&
      !preOrderAvailableAt
    ) {
      return res.status(400).json({
        error: "Enter the expected availability date in year-month-day format.",
      });
    }
    const isPreOrder = req.body.isPreOrder ?? false;
    if (isPreOrder && !preOrderAvailableAt) {
      return res.status(400).json({
        error: "Set an expected availability date for pre-order products.",
      });
    }
    if (
      req.body.salePrice !== undefined &&
      req.body.salePrice !== null &&
      (!Number.isFinite(Number(req.body.salePrice)) ||
        Number(req.body.salePrice) <= 0 ||
        Number(req.body.salePrice) >= Number(price))
    ) {
      return res.status(400).json({
        error: "Sale price must be a positive amount lower than the regular price.",
      });
    }
    const showInPickedForToday = req.body.showInPickedForToday ?? false;
    const showInDealsWorthGrabbing =
      req.body.showInDealsWorthGrabbing ?? false;
    if (
      showInDealsWorthGrabbing &&
      (!req.body.salePrice || Number(req.body.salePrice) >= Number(price))
    ) {
      return res.status(400).json({
        error: "Set a sale price lower than the regular price before featuring a product in Deals worth grabbing.",
      });
    }
    if (
      req.body.unitCost !== undefined &&
      req.body.unitCost !== null &&
      (!Number.isFinite(Number(req.body.unitCost)) || Number(req.body.unitCost) < 0)
    ) {
      return res.status(400).json({ error: "Unit cost must be a non-negative number." });
    }
    const imageUrls = adminProductImages(req.body);
    if (imageUrls === null) {
      return res
        .status(400)
        .json({ error: "Upload between one and four valid product images." });
    }

    if (await isDatabaseReady()) {
      const categorySlug = String(category);
      const existingCategory = await prisma.category.findUnique({
        where: { slug: categorySlug },
      });

      const categoryRecord =
        existingCategory ??
        (await prisma.category.create({
          data: {
            name: categorySlug
              .split("-")
              .map(
                (segment) => segment.charAt(0).toUpperCase() + segment.slice(1),
              )
              .join(" "),
            slug: categorySlug,
            description: `Auto-created category for ${categorySlug}`,
            active: true,
          },
        }));

      const product = await prisma.product.create({
        data: {
          name: String(name),
          slug: toSlug(`${String(name)}-${Date.now()}`),
          sku: `SKU-${Date.now()}`,
          description: String(description),
          shortDescription,
          colors,
          price: req.body.salePrice ? Number(req.body.salePrice) : Number(price),
          originalPrice: req.body.salePrice ? Number(price) : null,
          unitCost: req.body.unitCost == null ? null : Number(req.body.unitCost),
          stock: Number(stock ?? 0),
          isPreOrder,
          preOrderAvailableAt: isPreOrder ? preOrderAvailableAt : null,
          featured: Boolean(req.body.featured),
          showInPickedForToday,
          showInDealsWorthGrabbing,
          published: true,
          categoryId: categoryRecord.id,
          ...(imageUrls
            ? {
                images: {
                  create: imageUrls.map((url, index) => ({
                    url,
                    isPrimary: index === 0,
                  })),
                },
              }
            : {}),
          variants: {
            create: sizes.map((size) => ({
              sku: `SKU-${randomUUID()}`,
              name: size,
              price: req.body.salePrice ? Number(req.body.salePrice) : Number(price),
              stock: Number(stock),
            })),
          },
        },
      });
      return res.status(201).json({
        product: {
          id: product.id,
          name: product.name,
          slug: product.slug,
          description: product.description,
          shortDescription: product.shortDescription,
          category: categoryRecord.slug,
          price: Number(product.originalPrice ?? product.price),
          salePrice: product.originalPrice
            ? Number(product.price)
            : undefined,
          unitCost: product.unitCost == null ? null : Number(product.unitCost),
          stock: product.stock,
          isPreOrder: product.isPreOrder,
          preOrderAvailableAt: toDateOnly(product.preOrderAvailableAt),
          sizes,
          colors,
          featured: product.featured,
          showInPickedForToday: product.showInPickedForToday,
          showInDealsWorthGrabbing: product.showInDealsWorthGrabbing,
          published: product.published,
          image: imageUrls?.[0] ?? "",
          images: imageUrls ?? [],
        },
      });
    }

    const product = {
      id: `prod-${Date.now()}`,
      name: String(name),
      slug: toSlug(String(name)),
      description: String(description),
      shortDescription,
      colors,
      category: String(category),
      price: Number(price),
      salePrice: Number(req.body.salePrice ?? 0) || undefined,
      unitCost: req.body.unitCost == null ? null : Number(req.body.unitCost),
      stock: Number(stock ?? 0),
      isPreOrder,
      preOrderAvailableAt: isPreOrder
        ? toDateOnly(preOrderAvailableAt)
        : null,
      sizes,
      featured: Boolean(req.body.featured),
      showInPickedForToday,
      showInDealsWorthGrabbing,
      published: true,
      image: imageUrls?.[0] ?? "",
      images: imageUrls ?? [],
    };

    store.products.push(product);
    return res.status(201).json({ product });
  });

  router.post("/api/admin/uploads", async (req: Request, res: Response) => {
    if (!(await isAdminRequest(req, store))) {
      return res.status(403).json({ error: "Administrator access required" });
    }

    try {
      const image = await saveUploadedImage(req.body?.image);
      return res.status(201).json({ image });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not save uploaded image.";
      return res.status(400).json({ error: message });
    }
  });

  router.patch(
    "/api/admin/products/:id",
    async (req: Request, res: Response) => {
      if (!(await isAdminRequest(req, store))) {
        return res.status(403).json({ error: "Administrator access required" });
      }

      const productId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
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
      const sizesProvided = req.body?.sizes !== undefined;
      const productSizes = sizesProvided
        ? parseProductValues(req.body.sizes)
        : null;
      if (sizesProvided && !productSizes) {
        return res.status(400).json({
          error: "Enter up to 20 unique sizes or options, each no longer than 32 characters.",
        });
      }
      const colorsProvided = req.body?.colors !== undefined;
      const productColors = colorsProvided
        ? parseProductValues(req.body.colors)
        : null;
      if (colorsProvided && !productColors) {
        return res.status(400).json({
          error: "Enter up to 20 unique colors, each no longer than 32 characters.",
        });
      }
      if (
        req.body?.price !== undefined &&
        (!Number.isFinite(Number(req.body.price)) || Number(req.body.price) <= 0)
      ) {
        return res.status(400).json({ error: "Price must be a positive number." });
      }
      if (
        req.body?.stock !== undefined &&
        (!Number.isInteger(Number(req.body.stock)) || Number(req.body.stock) < 0)
      ) {
        return res.status(400).json({ error: "Stock must be a non-negative whole number." });
      }
      if (
        req.body?.isPreOrder !== undefined &&
        typeof req.body.isPreOrder !== "boolean"
      ) {
        return res.status(400).json({ error: "Pre-order must be true or false." });
      }
      if (
        (req.body?.showInPickedForToday !== undefined &&
          typeof req.body.showInPickedForToday !== "boolean") ||
        (req.body?.showInDealsWorthGrabbing !== undefined &&
          typeof req.body.showInDealsWorthGrabbing !== "boolean")
      ) {
        return res.status(400).json({
          error: "Homepage product placements must be true or false.",
        });
      }
      const availabilityDateProvided =
        req.body?.preOrderAvailableAt !== undefined;
      const rawAvailabilityDate = req.body?.preOrderAvailableAt;
      const requestedAvailabilityDate =
        rawAvailabilityDate === null || rawAvailabilityDate === ""
          ? null
          : parseDateOnly(rawAvailabilityDate);
      if (
        availabilityDateProvided &&
        rawAvailabilityDate !== null &&
        rawAvailabilityDate !== "" &&
        !requestedAvailabilityDate
      ) {
        return res.status(400).json({
          error: "Enter the expected availability date in year-month-day format.",
        });
      }
      if (
        req.body?.salePrice !== undefined &&
        req.body.salePrice !== null &&
        (!Number.isFinite(Number(req.body.salePrice)) || Number(req.body.salePrice) <= 0)
      ) {
        return res.status(400).json({ error: "Sale price must be a positive number." });
      }
      if (
        req.body?.salePrice !== undefined &&
        req.body.salePrice !== null &&
        req.body?.price !== undefined &&
        Number(req.body.salePrice) >= Number(req.body.price)
      ) {
        return res.status(400).json({ error: "Sale price must be lower than the regular price." });
      }
      if (
        req.body?.unitCost !== undefined &&
        req.body.unitCost !== null &&
        (!Number.isFinite(Number(req.body.unitCost)) || Number(req.body.unitCost) < 0)
      ) {
        return res.status(400).json({ error: "Unit cost must be a non-negative number." });
      }
      const imageUrls = adminProductImages(req.body);
      if (imageUrls === null) {
        return res
          .status(400)
          .json({ error: "Upload between one and four valid product images." });
      }

      if (await isDatabaseReady()) {
        const categorySlug = req.body?.category
          ? String(req.body.category)
          : undefined;
        const category = categorySlug
          ? await prisma.category.upsert({
              where: { slug: categorySlug },
              update: { name: categorySlug },
              create: {
                name: categorySlug,
                slug: categorySlug,
                description: `Auto-created category for ${categorySlug}`,
                active: true,
              },
            })
          : undefined;

        const existing = await prisma.product.findUnique({
          where: { id: productId ?? "" },
          include: { variants: true },
        });

        if (!existing) {
          return res.status(404).json({ error: "Product not found." });
        }

        const nextShowInDealsWorthGrabbing =
          req.body?.showInDealsWorthGrabbing !== undefined
            ? req.body.showInDealsWorthGrabbing
            : existing.showInDealsWorthGrabbing;
        const nextRegularPrice = Number(
          req.body?.price ?? existing.originalPrice ?? existing.price,
        );
        const nextSalePrice =
          req.body?.salePrice !== undefined
            ? req.body.salePrice === null
              ? null
              : Number(req.body.salePrice)
            : existing.originalPrice !== null
              ? Number(existing.price)
              : null;
        if (
          nextShowInDealsWorthGrabbing &&
          (nextSalePrice === null || nextSalePrice >= nextRegularPrice)
        ) {
          return res.status(400).json({
            error: "Set a sale price lower than the regular price before featuring a product in Deals worth grabbing.",
          });
        }

        const nextIsPreOrder =
          req.body?.isPreOrder !== undefined
            ? req.body.isPreOrder
            : existing.isPreOrder;
        const nextAvailabilityDate = availabilityDateProvided
          ? requestedAvailabilityDate
          : existing.preOrderAvailableAt;
        if (nextIsPreOrder && !nextAvailabilityDate) {
          return res.status(400).json({
            error: "Set an expected availability date for pre-order products.",
          });
        }

        const updated = await prisma.product.update({
          where: { id: existing.id },
          data: {
            name: req.body?.name ? String(req.body.name) : undefined,
            description: req.body?.description
              ? String(req.body.description)
              : undefined,
            shortDescription:
              req.body?.shortDescription !== undefined
                ? req.body.shortDescription.trim()
                : undefined,
            price:
              req.body?.salePrice !== undefined
                ? req.body.salePrice === null
                  ? Number(req.body.price ?? existing.price)
                  : Number(req.body.salePrice)
                : req.body?.price !== undefined
                  ? existing.originalPrice !== null
                    ? Number(existing.price)
                    : Number(req.body.price)
                  : undefined,
            originalPrice:
              req.body?.salePrice !== undefined
                ? req.body.salePrice === null
                  ? null
                  : Number(req.body.price)
                : req.body?.price !== undefined
                  ? existing.originalPrice !== null
                    ? Number(req.body.price)
                    : null
                  : undefined,
            unitCost: req.body?.unitCost !== undefined
              ? req.body.unitCost === null
                ? null
                : Number(req.body.unitCost)
              : undefined,
            stock:
              req.body?.stock !== undefined
                ? Number(req.body.stock)
                : undefined,
            isPreOrder:
              req.body?.isPreOrder !== undefined
                ? req.body.isPreOrder
                : undefined,
            preOrderAvailableAt: nextIsPreOrder
              ? availabilityDateProvided
                ? requestedAvailabilityDate
                : undefined
              : null,
            colors: colorsProvided ? productColors ?? undefined : undefined,
            featured:
              req.body?.featured !== undefined
                ? Boolean(req.body.featured)
                : undefined,
            showInPickedForToday:
              req.body?.showInPickedForToday !== undefined
                ? req.body.showInPickedForToday
                : undefined,
            showInDealsWorthGrabbing:
              req.body?.showInDealsWorthGrabbing !== undefined
                ? req.body.showInDealsWorthGrabbing
                : undefined,
            published:
              req.body?.published !== undefined
                ? Boolean(req.body.published)
                : undefined,
            categoryId: category?.id ?? existing.categoryId ?? undefined,
          },
        });
        if (req.body?.images !== undefined && imageUrls) {
          await prisma.productImage.deleteMany({
            where: { productId: existing.id },
          });
          await prisma.productImage.createMany({
            data: imageUrls.map((url, index) => ({
              productId: existing.id,
              url,
              isPrimary: index === 0,
            })),
          });
        }
        if (sizesProvided && productSizes) {
          const variantsToDelete = existing.variants
            .filter((variant) => !productSizes.includes(variant.name))
            .map((variant) => variant.id);
          if (variantsToDelete.length) {
            await prisma.productVariant.deleteMany({
              where: { id: { in: variantsToDelete } },
            });
          }
          const currentSizes = new Set(
            existing.variants
              .filter((variant) => productSizes.includes(variant.name))
              .map((variant) => variant.name),
          );
          const sizesToCreate = productSizes.filter(
            (size) => !currentSizes.has(size),
          );
          if (sizesToCreate.length) {
            const variantPrice =
              req.body.salePrice !== undefined
                ? req.body.salePrice === null
                  ? Number(req.body.price ?? existing.price)
                  : Number(req.body.salePrice)
                : req.body.price !== undefined
                  ? Number(req.body.price)
                  : Number(existing.price);
            await prisma.productVariant.createMany({
              data: sizesToCreate.map((size) => ({
                productId: existing.id,
                sku: `SKU-${randomUUID()}`,
                name: size,
                price: variantPrice,
                stock: Number(req.body.stock ?? existing.stock),
              })),
            });
          }
        }
        if (req.body?.image !== undefined && req.body?.images === undefined) {
          await prisma.productImage.updateMany({
            where: { productId: existing.id },
            data: { isPrimary: false },
          });
          await prisma.productImage.create({
            data: {
              productId: existing.id,
              url: req.body.image,
              isPrimary: true,
            },
          });
        }

        const categoryRecord = await prisma.category.findUnique({
          where: { id: updated.categoryId ?? "" },
        });
        const images = await prisma.productImage.findMany({
          where: { productId: existing.id },
        });
        const variants = await prisma.productVariant.findMany({
          where: { productId: existing.id },
        });

        return res.json({
          product: mapProduct({
            ...updated,
            category: categoryRecord,
            images,
            variants,
          }),
        });
      }

      const product = store.products.find((entry) => entry.id === productId);
      if (!product) {
        return res.status(404).json({ error: "Product not found." });
      }

      const nextShowInDealsWorthGrabbing =
        req.body?.showInDealsWorthGrabbing !== undefined
          ? req.body.showInDealsWorthGrabbing
          : Boolean(product.showInDealsWorthGrabbing);
      const nextRegularPrice =
        req.body?.price !== undefined ? Number(req.body.price) : product.price;
      const nextSalePrice =
        req.body?.salePrice !== undefined
          ? req.body.salePrice === null
            ? null
            : Number(req.body.salePrice)
          : product.salePrice ?? null;
      if (
        nextShowInDealsWorthGrabbing &&
        (nextSalePrice === null || nextSalePrice >= nextRegularPrice)
      ) {
        return res.status(400).json({
          error: "Set a sale price lower than the regular price before featuring a product in Deals worth grabbing.",
        });
      }

      const nextIsPreOrder =
        req.body?.isPreOrder !== undefined
          ? req.body.isPreOrder
          : Boolean(product.isPreOrder);
      const nextAvailabilityDate = availabilityDateProvided
        ? requestedAvailabilityDate
        : parseDateOnly(product.preOrderAvailableAt);
      if (nextIsPreOrder && !nextAvailabilityDate) {
        return res.status(400).json({
          error: "Set an expected availability date for pre-order products.",
        });
      }

      if (req.body?.name) product.name = String(req.body.name);
      if (req.body?.description)
        product.description = String(req.body.description);
      if (req.body?.shortDescription !== undefined) {
        product.shortDescription = req.body.shortDescription.trim();
      }
      if (req.body?.category) product.category = String(req.body.category);
      if (req.body?.price !== undefined) product.price = Number(req.body.price);
      if (req.body?.salePrice !== undefined) {
        product.salePrice =
          req.body.salePrice === null
            ? undefined
            : Number(req.body.salePrice) || undefined;
      }
      if (req.body?.stock !== undefined) product.stock = Number(req.body.stock);
      if (req.body?.unitCost !== undefined) {
        product.unitCost = req.body.unitCost === null ? null : Number(req.body.unitCost);
      }
      if (req.body?.isPreOrder !== undefined)
        product.isPreOrder = req.body.isPreOrder;
      if (sizesProvided && productSizes) product.sizes = productSizes;
      if (colorsProvided && productColors) product.colors = productColors;
      product.preOrderAvailableAt = nextIsPreOrder
        ? toDateOnly(nextAvailabilityDate)
        : null;
      if (req.body?.featured !== undefined)
        product.featured = Boolean(req.body.featured);
      if (req.body?.showInPickedForToday !== undefined)
        product.showInPickedForToday = req.body.showInPickedForToday;
      if (req.body?.showInDealsWorthGrabbing !== undefined)
        product.showInDealsWorthGrabbing = req.body.showInDealsWorthGrabbing;
      if (imageUrls && req.body?.images !== undefined) {
        product.images = imageUrls;
        product.image = imageUrls[0];
      } else if (imageUrls) {
        product.images = [...(product.images ?? (product.image ? [product.image] : [])), ...imageUrls];
        product.image = imageUrls[0];
      }

      return res.json({ product });
    },
  );

  router.delete(
    "/api/admin/products/:id",
    async (req: Request, res: Response) => {
      if (!(await isAdminRequest(req, store))) {
        return res.status(403).json({ error: "Administrator access required" });
      }

      const productId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;

      if (await isDatabaseReady()) {
        const existing = await prisma.product.findUnique({
          where: { id: productId ?? "" },
        });

        if (!existing) {
          return res.status(404).json({ error: "Product not found." });
        }

        await prisma.product.delete({ where: { id: existing.id } });
        return res.json({ success: true, id: existing.id });
      }

      const index = store.products.findIndex((entry) => entry.id === productId);
      if (index === -1) {
        return res.status(404).json({ error: "Product not found." });
      }

      const [removed] = store.products.splice(index, 1);
      if (!removed) {
        return res.status(404).json({ error: "Product not found." });
      }

      return res.json({ success: true, id: removed.id });
    },
  );

  router.patch(
    "/api/admin/orders/:id/delivery-payment",
    async (req: Request, res: Response) => {
      if (!(await isAdminRequest(req, store))) {
        return res.status(403).json({ error: "Administrator access required" });
      }

      const orderId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      if (await isDatabaseReady()) {
        const existing = await prisma.order.findUnique({
          where: { id: orderId ?? "" },
          select: { id: true, total: true },
        });
        if (!existing) return res.status(404).json({ error: "Order not found." });
        const updated = await prisma.order.updateMany({
          where: {
            id: orderId ?? "",
            isPreOrder: true,
            status: "DELIVERED",
            paymentStatus: "PARTIAL",
            deliveryBalance: { gt: 0 },
          },
          data: {
            amountPaid: existing.total,
            deliveryBalance: 0,
            paymentStatus: "SUCCESS",
          },
        });
        if (updated.count !== 1) {
          return res.status(409).json({
            error: "Only delivered pre-orders with an outstanding balance can be settled.",
          });
        }
        const order = await prisma.order.findUnique({
          where: { id: orderId ?? "" },
          select: { id: true, amountPaid: true, deliveryBalance: true, paymentStatus: true },
        });
        if (!order) return res.status(404).json({ error: "Order not found." });
        return res.json({
          order: {
            id: order.id,
            amountPaid: Number(order.amountPaid),
            deliveryBalance: Number(order.deliveryBalance),
            paymentStatus: order.paymentStatus,
          },
        });
      }

      const order = store.orders.find((entry) => entry.id === (orderId ?? ""));
      if (!order) return res.status(404).json({ error: "Order not found." });
      if (
        !order.isPreOrder ||
        order.status !== "delivered" ||
        order.paymentStatus !== "partial" ||
        !order.deliveryBalance
      ) {
        return res.status(409).json({
          error: "Only delivered pre-orders with an outstanding balance can be settled.",
        });
      }
      order.amountPaid = order.total;
      order.deliveryBalance = 0;
      order.paymentStatus = "success";
      return res.json({ order });
    },
  );

  router.patch(
    "/api/admin/orders/:id/status",
    async (req: Request, res: Response) => {
      if (!(await isAdminRequest(req, store))) {
        return res.status(403).json({ error: "Administrator access required" });
      }

      const orderId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;

      if (await isDatabaseReady()) {
        const order = await prisma.order.findUnique({
          where: { id: orderId ?? "" },
        });

        if (!order) {
          return res.status(404).json({ error: "Order not found." });
        }

        const nextStatus = Array.isArray(req.body?.status)
          ? req.body.status[0]
          : req.body?.status;
        const normalizedStatus = toOrderStatus(String(nextStatus ?? order.status));
        if (
          order.status === "CANCELLED" &&
          ["SHIPPED", "DELIVERED"].includes(normalizedStatus)
        ) {
          return res.status(409).json({ error: "A cancelled order cannot be shipped." });
        }
        const updated = await prisma.order.updateMany({
          where: { id: orderId ?? "", status: { not: "CANCELLED" } },
          data: { status: normalizedStatus },
        });
        if (updated.count !== 1) {
          return res.status(409).json({ error: "A cancelled order cannot be changed." });
        }

        return res.json({
          order: {
            id: order.id,
            status: normalizedStatus,
          },
        });
      }

      const nextStatus = Array.isArray(req.body?.status)
        ? req.body.status[0]
        : req.body?.status;
      const order = store.orders.find((entry) => entry.id === (orderId ?? ""));
      if (!order) {
        return res.status(404).json({ error: "Order not found." });
      }

      const normalizedStatus = String(nextStatus ?? order.status).toLowerCase();
      if (
        order.status === "cancelled" &&
        ["shipped", "delivered"].includes(normalizedStatus)
      ) {
        return res.status(409).json({ error: "A cancelled order cannot be shipped." });
      }
      order.status = normalizedStatus as typeof order.status;
      return res.json({ order });
    },
  );

  router.patch(
    "/api/admin/orders/:id/tracking",
    async (req: Request, res: Response) => {
      if (!(await isAdminRequest(req, store))) {
        return res.status(403).json({ error: "Administrator access required" });
      }

      const orderId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const trackingNo = String(req.body?.trackingNo ?? "").trim();
      const status = String(req.body?.status ?? "processing").toLowerCase();
      if (!["pending", "processing", "shipped", "delivered"].includes(status)) {
        return res.status(400).json({ error: "Choose a valid tracking status." });
      }
      if (trackingNo.length > 100) {
        return res.status(400).json({ error: "Tracking number must be 100 characters or fewer." });
      }

      if (await isDatabaseReady()) {
        const order = await prisma.order.findUnique({ where: { id: orderId ?? "" } });
        if (!order) return res.status(404).json({ error: "Order not found." });
        if (
          order.status === "CANCELLED" &&
          ["shipped", "delivered"].includes(status)
        ) {
          return res.status(409).json({ error: "A cancelled order cannot be shipped." });
        }
        if (status === "shipped" || status === "delivered") {
          const updated = await prisma.order.updateMany({
            where: { id: order.id, status: { not: "CANCELLED" } },
            data: { status: toOrderStatus(status) },
          });
          if (updated.count !== 1) {
            return res.status(409).json({ error: "A cancelled order cannot be shipped." });
          }
        }

        const current = await prisma.shipment.findFirst({ where: { orderId: order.id } });
        const shipment = current
          ? await prisma.shipment.update({
              where: { id: current.id },
              data: { trackingNo: trackingNo || null, status },
            })
          : await prisma.shipment.create({
              data: { orderId: order.id, trackingNo: trackingNo || null, status },
            });
        return res.json({ tracking: shipment });
      }

      const order = store.orders.find((entry) => entry.id === orderId);
      if (!order) return res.status(404).json({ error: "Order not found." });
      if (
        order.status === "cancelled" &&
        ["shipped", "delivered"].includes(status)
      ) {
        return res.status(409).json({ error: "A cancelled order cannot be shipped." });
      }
      const now = new Date().toISOString();
      const shipment = store.shipments.find((entry) => entry.orderId === order.id);
      if (shipment) {
        shipment.trackingNo = trackingNo || null;
        shipment.status = status;
        shipment.updatedAt = now;
      } else {
        store.shipments.push({
          id: `shipment-${Date.now()}`,
          orderId: order.id,
          trackingNo: trackingNo || null,
          status,
          updatedAt: now,
        });
      }
      if (status === "shipped" || status === "delivered") {
        order.status = status;
      }
      return res.json({ tracking: store.shipments.find((entry) => entry.orderId === order.id) });
    },
  );
};

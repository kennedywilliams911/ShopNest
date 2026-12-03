import { randomUUID } from "node:crypto";
import type { Request, Response, Router } from "express";
import { prisma } from "../lib/prisma.js";
import { isDatabaseReady, type Store } from "../lib/store.js";
import { isPlatformAdmin, toPublicRole } from "../lib/roles.js";

const eventTypes = new Set([
  "page_view",
  "product_view",
  "add_to_cart",
  "checkout_start",
  "purchase",
]);
const intervals = new Set(["hourly", "daily", "weekly", "monthly", "yearly"]);
const validOrderStatuses = new Set(["PENDING", "PAID", "PROCESSING", "SHIPPED", "DELIVERED"]);
const databaseUnavailable = () =>
  Boolean(process.env.DATABASE_URL?.trim()) &&
  process.env.NODE_ENV !== "test" &&
  process.env.VITEST !== "true";
const stringField = (value: unknown, maxLength: number) =>
  typeof value === "string" && value.length <= maxLength ? value.trim() : "";

type Range = {
  from: Date;
  to: Date;
  previousFrom: Date;
  previousTo: Date;
  days: number;
};

const dateRange = (req: Request): Range | null => {
  const now = new Date();
  const to = req.query.to
    ? new Date(`${String(req.query.to)}T23:59:59.999Z`)
    : new Date(now);
  const from = req.query.from
    ? new Date(`${String(req.query.from)}T00:00:00.000Z`)
    : new Date(to.getTime() - 29 * 24 * 60 * 60 * 1000);
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from >= to) {
    return null;
  }
  const days = Math.ceil((to.getTime() - from.getTime()) / 86_400_000);
  if (days > 366) return null;
  const previousTo = new Date(from.getTime());
  const previousFrom = new Date(from.getTime() - (to.getTime() - from.getTime()));
  return { from, to, previousFrom, previousTo, days };
};

const bucketKey = (value: Date, interval: string) => {
  const date = new Date(value);
  if (interval === "hourly") {
    date.setUTCMinutes(0, 0, 0);
    return date.toISOString();
  }
  if (interval === "weekly") {
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    return date.toISOString().slice(0, 10);
  }
  if (interval === "monthly") return date.toISOString().slice(0, 7);
  if (interval === "yearly") return String(date.getUTCFullYear());
  return date.toISOString().slice(0, 10);
};

const percentChange = (current: number, previous: number) =>
  previous === 0 ? (current === 0 ? 0 : null) : ((current - previous) / previous) * 100;

const channelFor = (source?: string | null, medium?: string | null, referrer?: string | null) => {
  const sourceValue = (source ?? "").toLowerCase();
  const mediumValue = (medium ?? "").toLowerCase();
  if (mediumValue === "email" || sourceValue.includes("email")) return "Email";
  if (mediumValue === "paid" || mediumValue === "cpc" || mediumValue === "ads") return "Paid Ads";
  if (["facebook", "instagram", "tiktok", "twitter", "x", "linkedin", "youtube"].some((name) => sourceValue.includes(name))) return "Social Media";
  if (sourceValue || referrer) return "Organic / Referral";
  return "Direct";
};

const toNumber = (value: unknown) => Number(value ?? 0);
const orderStatus = (value: string) => value.toUpperCase();
const orderRevenue = (order: any) => toNumber(order.subtotal);
const isAdminRequest = async (req: Request, store: Store, useDatabase: boolean) => {
  if (req.user && isPlatformAdmin(req.user.role)) return true;
  const userId = String(req.headers["x-user-id"] ?? "");
  if (useDatabase && userId) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    return isPlatformAdmin(user ? toPublicRole(user.role) : undefined);
  }
  return store.users.some((user) => user.id === userId && isPlatformAdmin(user.role));
};

const summarize = ({
  range,
  interval,
  orders,
  previousOrders,
  events,
  previousEvents,
  allDeliveredOrders,
  products,
  returns,
  reminders,
  abandonedCarts,
}: {
  range: Range;
  interval: string;
  orders: any[];
  previousOrders: any[];
  events: any[];
  previousEvents: any[];
  allDeliveredOrders: any[];
  products: any[];
  returns: any[];
  reminders: any[];
  abandonedCarts: any[];
}) => {
  const delivered = orders.filter((order) => orderStatus(order.status) === "DELIVERED");
  const previousDelivered = previousOrders.filter((order) => orderStatus(order.status) === "DELIVERED");
  const revenue = delivered.reduce((sum, order) => sum + orderRevenue(order), 0);
  const previousRevenue = previousDelivered.reduce((sum, order) => sum + orderRevenue(order), 0);
  const validOrders = orders.filter((order) => validOrderStatuses.has(orderStatus(order.status)));
  const previousValidOrders = previousOrders.filter((order) => validOrderStatuses.has(orderStatus(order.status)));

  const profitFor = (source: any[]) => {
    const completed = source.filter((order) => orderStatus(order.status) === "DELIVERED");
    const completeOrders = completed.filter((order) =>
      order.shippingCost !== null &&
      order.shippingCost !== undefined &&
      order.discount !== null &&
      order.discount !== undefined &&
      order.items.every((item: any) => item.unitCost !== null && item.unitCost !== undefined),
    );
    const netProfit = completeOrders.reduce((sum, order) => {
      const costs = order.items.reduce(
        (itemSum: number, item: any) => itemSum + toNumber(item.unitCost) * item.quantity,
        0,
      );
      return sum + orderRevenue(order) - toNumber(order.discount) -
        toNumber(order.tax) - toNumber(order.shippingCost) - costs;
    }, 0);
    return { netProfit, completeOrders: completeOrders.length, deliveredOrders: completed.length };
  };
  const profit = profitFor(orders);
  const previousProfit = profitFor(previousOrders);

  const sessions = new Set(events.filter((event) => event.eventType === "page_view").map((event) => event.sessionId));
  const previousSessions = new Set(previousEvents.filter((event) => event.eventType === "page_view").map((event) => event.sessionId));
  const purchaseSessions = new Set(events.filter((event) => event.eventType === "purchase").map((event) => event.sessionId));
  const previousPurchaseSessions = new Set(previousEvents.filter((event) => event.eventType === "purchase").map((event) => event.sessionId));
  const conversionRate = sessions.size
    ? ([...purchaseSessions].filter((sessionId) => sessions.has(sessionId)).length / sessions.size) * 100
    : 0;
  const previousConversionRate = previousSessions.size
    ? ([...previousPurchaseSessions].filter((sessionId) => previousSessions.has(sessionId)).length / previousSessions.size) * 100
    : 0;
  const aov = delivered.length ? revenue / delivered.length : 0;
  const previousAov = previousDelivered.length ? previousRevenue / previousDelivered.length : 0;

  const seriesByPeriod = new Map<string, { revenue: number; orders: number; deliveredOrders: number }>();
  const previousSeriesByPeriod = new Map<string, { revenue: number; orders: number; deliveredOrders: number }>();
  const profitByPeriod = new Map<string, { value: number; complete: boolean }>();
  const visitorSessionsByPeriod = new Map<string, Set<string>>();
  const purchaseSessionsByPeriod = new Map<string, Set<string>>();
  const sessionPeriod = new Map<string, string>();
  for (const order of delivered) {
    const key = bucketKey(new Date(order.createdAt), interval);
    const entry = seriesByPeriod.get(key) ?? { revenue: 0, orders: 0, deliveredOrders: 0 };
    entry.revenue += orderRevenue(order);
    entry.deliveredOrders += 1;
    seriesByPeriod.set(key, entry);
    const profitEntry = profitByPeriod.get(key) ?? { value: 0, complete: true };
    if (
      order.shippingCost === null ||
      order.shippingCost === undefined ||
      order.discount === null ||
      order.discount === undefined ||
      order.items.some((item: any) => item.unitCost === null || item.unitCost === undefined)
    ) {
      profitEntry.complete = false;
    } else {
      profitEntry.value += orderRevenue(order) - toNumber(order.discount) -
        toNumber(order.tax) - toNumber(order.shippingCost) -
        order.items.reduce((sum: number, item: any) => sum + toNumber(item.unitCost) * item.quantity, 0);
    }
    profitByPeriod.set(key, profitEntry);
  }
  for (const order of validOrders) {
    const key = bucketKey(new Date(order.createdAt), interval);
    const entry = seriesByPeriod.get(key) ?? { revenue: 0, orders: 0, deliveredOrders: 0 };
    entry.orders += 1;
    seriesByPeriod.set(key, entry);
  }
  for (const order of previousDelivered) {
    const key = bucketKey(new Date(order.createdAt), interval);
    const entry = previousSeriesByPeriod.get(key) ?? { revenue: 0, orders: 0, deliveredOrders: 0 };
    entry.revenue += orderRevenue(order);
    entry.deliveredOrders += 1;
    previousSeriesByPeriod.set(key, entry);
  }
  for (const order of previousValidOrders) {
    const key = bucketKey(new Date(order.createdAt), interval);
    const entry = previousSeriesByPeriod.get(key) ?? { revenue: 0, orders: 0, deliveredOrders: 0 };
    entry.orders += 1;
    previousSeriesByPeriod.set(key, entry);
  }
  for (const event of events) {
    if (event.eventType === "page_view") {
      const key = bucketKey(new Date(event.createdAt), interval);
      const visitors = visitorSessionsByPeriod.get(key) ?? new Set<string>();
      visitors.add(event.sessionId);
      visitorSessionsByPeriod.set(key, visitors);
      if (!sessionPeriod.has(event.sessionId)) sessionPeriod.set(event.sessionId, key);
    }
  }
  for (const event of events) {
    if (event.eventType !== "purchase") continue;
    const key = sessionPeriod.get(event.sessionId) ?? bucketKey(new Date(event.createdAt), interval);
    const purchasers = purchaseSessionsByPeriod.get(key) ?? new Set<string>();
    purchasers.add(event.sessionId);
    purchaseSessionsByPeriod.set(key, purchasers);
  }
  const previousVisitorsByPeriod = new Map<string, Set<string>>();
  const previousPurchasersByPeriod = new Map<string, Set<string>>();
  const previousSessionPeriod = new Map<string, string>();
  for (const event of previousEvents) {
    if (event.eventType !== "page_view") continue;
    const key = bucketKey(new Date(event.createdAt), interval);
    const visitors = previousVisitorsByPeriod.get(key) ?? new Set<string>();
    visitors.add(event.sessionId);
    previousVisitorsByPeriod.set(key, visitors);
    if (!previousSessionPeriod.has(event.sessionId)) previousSessionPeriod.set(event.sessionId, key);
  }
  for (const event of previousEvents) {
    if (event.eventType !== "purchase") continue;
    const key = previousSessionPeriod.get(event.sessionId) ?? bucketKey(new Date(event.createdAt), interval);
    const purchasers = previousPurchasersByPeriod.get(key) ?? new Set<string>();
    purchasers.add(event.sessionId);
    previousPurchasersByPeriod.set(key, purchasers);
  }
  const periodLength = range.to.getTime() - range.from.getTime();
  const seriesKeys = new Set([
    ...seriesByPeriod.keys(),
    ...visitorSessionsByPeriod.keys(),
  ]);
  const series = [...seriesKeys]
    .sort((a, b) => a.localeCompare(b))
    .map((date) => {
      const value = seriesByPeriod.get(date) ?? { revenue: 0, orders: 0, deliveredOrders: 0 };
      const currentBucket = interval === "monthly"
        ? new Date(`${date}-01T00:00:00.000Z`)
        : interval === "yearly"
          ? new Date(`${date}-01-01T00:00:00.000Z`)
          : new Date(date);
      const previousKey = bucketKey(new Date(currentBucket.getTime() - periodLength), interval);
      const visitors = visitorSessionsByPeriod.get(date) ?? new Set<string>();
      const purchasers = purchaseSessionsByPeriod.get(date) ?? new Set<string>();
      const previousVisitors = previousVisitorsByPeriod.get(previousKey) ?? new Set<string>();
      const previousPurchasers = previousPurchasersByPeriod.get(previousKey) ?? new Set<string>();
      return {
        date,
        revenue: value.revenue,
        orders: value.orders,
        previousRevenue: previousSeriesByPeriod.get(previousKey)?.revenue ?? 0,
        netProfit: profitByPeriod.get(date)?.complete ? profitByPeriod.get(date)?.value ?? 0 : null,
        averageOrderValue: value.deliveredOrders ? value.revenue / value.deliveredOrders : 0,
        conversionRate: visitors.size
          ? ([...purchasers].filter((sessionId) => visitors.has(sessionId)).length / visitors.size) * 100
          : 0,
        previousConversionRate: previousVisitors.size
          ? ([...previousPurchasers].filter((sessionId) => previousVisitors.has(sessionId)).length / previousVisitors.size) * 100
          : 0,
      };
    });

  const productById = new Map(products.map((product) => [product.id, product]));
  const productStats = new Map<string, { unitsSold: number; revenue: number; views: number; returned: number }>();
  for (const order of delivered) {
    for (const item of order.items) {
      const current = productStats.get(item.productId) ?? { unitsSold: 0, revenue: 0, views: 0, returned: 0 };
      current.unitsSold += item.quantity;
      current.revenue += toNumber(item.totalPrice ?? item.unitPrice * item.quantity);
      productStats.set(item.productId, current);
    }
  }
  for (const event of events) {
    if (event.eventType !== "product_view" || !event.productId) continue;
    const current = productStats.get(event.productId) ?? { unitsSold: 0, revenue: 0, views: 0, returned: 0 };
    current.views += 1;
    productStats.set(event.productId, current);
  }
  for (const entry of returns) {
    const productId = entry.orderItem?.productId ?? entry.productId;
    if (!productId) continue;
    const current = productStats.get(productId) ?? { unitsSold: 0, revenue: 0, views: 0, returned: 0 };
    current.returned += entry.quantity;
    productStats.set(productId, current);
  }

  const productRows = [...productById.values()].map((product: any) => {
    const stats = productStats.get(product.id) ?? { unitsSold: 0, revenue: 0, views: 0, returned: 0 };
    const dailySales = stats.unitsSold / Math.max(1, range.days);
    return {
      id: product.id,
      name: product.name,
      sku: product.sku ?? "",
      image: product.images?.find((image: any) => image.isPrimary)?.url ?? product.image ?? "",
      category: product.category?.name ?? product.category ?? "",
      unitsSold: stats.unitsSold,
      revenue: stats.revenue,
      stock: product.stock ?? 0,
      views: stats.views,
      sellThroughRate: stats.unitsSold + (product.stock ?? 0)
        ? (stats.unitsSold / (stats.unitsSold + (product.stock ?? 0))) * 100
        : 0,
      daysOfStockRemaining: dailySales > 0 ? (product.stock ?? 0) / dailySales : null,
      returnedUnits: stats.returned,
      returnRate: stats.unitsSold ? (stats.returned / stats.unitsSold) * 100 : 0,
    };
  });
  const reasonCounts = new Map<string, number>();
  for (const entry of returns) reasonCounts.set(entry.reason, (reasonCounts.get(entry.reason) ?? 0) + entry.quantity);

  const firstDelivery = new Map<string, { createdAt: number; orderId: string }>();
  const lifetimeValue = new Map<string, number>();
  for (const order of allDeliveredOrders) {
    const created = new Date(order.createdAt).getTime();
    const prior = firstDelivery.get(order.userId);
    if (
      !prior ||
      created < prior.createdAt ||
      (created === prior.createdAt && String(order.id).localeCompare(prior.orderId) < 0)
    ) {
      firstDelivery.set(order.userId, { createdAt: created, orderId: String(order.id) });
    }
    lifetimeValue.set(order.userId, (lifetimeValue.get(order.userId) ?? 0) + orderRevenue(order));
  }
  const firstTimeUsers = new Set<string>();
  const repeatUsers = new Set<string>();
  const customerTypeRevenue = { firstTime: 0, returning: 0 };
  for (const order of delivered) {
    const isFirst = firstDelivery.get(order.userId)?.orderId === String(order.id);
    (isFirst ? firstTimeUsers : repeatUsers).add(order.userId);
    customerTypeRevenue[isFirst ? "firstTime" : "returning"] += orderRevenue(order);
  }

  const regions = new Map<string, { buyers: Set<string>; revenue: number }>();
  for (const order of delivered) {
    const address = order.shippingAddress && typeof order.shippingAddress === "object"
      ? order.shippingAddress as Record<string, unknown>
      : {};
    const label = [address.city, address.state, address.country]
      .filter((value) => typeof value === "string" && value.trim())
      .join(", ") || "Unknown";
    const item = regions.get(label) ?? { buyers: new Set<string>(), revenue: 0 };
    item.buyers.add(order.userId);
    item.revenue += orderRevenue(order);
    regions.set(label, item);
  }

  const sessionChannel = new Map<string, string>();
  for (const event of [...events].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())) {
    if (event.eventType === "page_view" && !sessionChannel.has(event.sessionId)) {
      sessionChannel.set(event.sessionId, channelFor(event.source, event.medium, event.referrer));
    }
  }
  const channelRows = new Map<string, { sessions: Set<string>; converted: Set<string>; revenue: number }>();
  const purchaseByOrder = new Map<string, any>();
  const convertedSessions = new Set(
    events.filter((event) => event.eventType === "purchase").map((event) => event.sessionId),
  );
  for (const event of events) {
    if (event.eventType === "purchase" && event.orderId) purchaseByOrder.set(event.orderId, event);
  }
  for (const [sessionId, channel] of sessionChannel) {
    const row = channelRows.get(channel) ?? { sessions: new Set<string>(), converted: new Set<string>(), revenue: 0 };
    row.sessions.add(sessionId);
    if (convertedSessions.has(sessionId)) row.converted.add(sessionId);
    channelRows.set(channel, row);
  }
  for (const order of delivered) {
    const purchase = purchaseByOrder.get(order.id);
    const channel = purchase
      ? sessionChannel.get(purchase.sessionId) ?? channelFor(purchase.source, purchase.medium, purchase.referrer)
      : "Direct";
    const row = channelRows.get(channel) ?? { sessions: new Set<string>(), converted: new Set<string>(), revenue: 0 };
    row.revenue += orderRevenue(order);
    channelRows.set(channel, row);
  }

  const funnelStages = ["page_view", "product_view", "add_to_cart", "checkout_start", "purchase"];
  const progressBySession = new Map<string, number>();
  const orderedEvents = [...events].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  for (const event of orderedEvents) {
    const progress = progressBySession.get(event.sessionId) ?? -1;
    if (event.eventType === funnelStages[progress + 1]) {
      progressBySession.set(event.sessionId, progress + 1);
    }
  }
  const funnelCounts = funnelStages.map((_, index) =>
    [...progressBySession.values()].filter((progress) => progress >= index).length,
  );
  const funnel = funnelStages.map((_, index) => {
    const count = funnelCounts[index] ?? 0;
    const previousCount = index === 0 ? count : funnelCounts[index - 1];
    return {
      stage: ["All Sessions", "Product Views", "Added to Cart", "Reached Checkout", "Completed Purchase"][index],
      sessions: count,
      dropOffRate: index === 0 || !previousCount
        ? 0
        : Math.max(0, ((previousCount - count) / previousCount) * 100),
    };
  });

  const remindersSent = reminders.filter((reminder) => reminder.sentAt).length;
  const remindersRecovered = reminders.filter((reminder) => reminder.sentAt && reminder.recoveredAt).length;
  const abandonedPotentialRevenue = abandonedCarts.reduce((sum, cart) => sum + cart.items.reduce(
    (cartSum: number, item: any) => cartSum + toNumber(item.product?.price ?? item.price) * item.quantity,
    0,
  ), 0);

  return {
    range: {
      from: range.from.toISOString(),
      to: range.to.toISOString(),
      previousFrom: range.previousFrom.toISOString(),
      previousTo: range.previousTo.toISOString(),
      interval,
    },
    kpis: {
      revenue: { value: revenue, change: percentChange(revenue, previousRevenue) },
      netProfit: {
        value: profit.deliveredOrders === profit.completeOrders ? profit.netProfit : null,
        change: profit.deliveredOrders === profit.completeOrders && previousProfit.deliveredOrders === previousProfit.completeOrders
          ? percentChange(profit.netProfit, previousProfit.netProfit)
          : null,
        completeOrders: profit.completeOrders,
        deliveredOrders: profit.deliveredOrders,
      },
      totalOrders: { value: validOrders.length, change: percentChange(validOrders.length, previousValidOrders.length) },
      averageOrderValue: { value: aov, change: percentChange(aov, previousAov) },
      conversionRate: { value: conversionRate, change: percentChange(conversionRate, previousConversionRate) },
    },
    series,
    revenueBreakdown: {
      categories: [...new Map(delivered.flatMap((order) => order.items.map((item: any) => {
        const category = productById.get(item.productId)?.category?.name ?? item.category ?? "Uncategorized";
        return [category, 0] as const;
      }))).keys()].map((category) => ({
        name: category,
        revenue: delivered.reduce((sum, order) => sum + order.items.filter((item: any) =>
          (productById.get(item.productId)?.category?.name ?? item.category ?? "Uncategorized") === category,
        ).reduce((subtotal: number, item: any) => subtotal + toNumber(item.totalPrice ?? item.unitPrice * item.quantity), 0), 0),
      })).sort((a, b) => b.revenue - a.revenue),
      paymentMethods: [...new Set(delivered.map((order) => order.paymentMethod))].map((method) => ({
        name: method,
        revenue: delivered.filter((order) => order.paymentMethod === method).reduce((sum, order) => sum + orderRevenue(order), 0),
      })),
      channels: [...channelRows.entries()].map(([name, row]) => ({
        name,
        sessions: row.sessions.size,
        conversionRate: row.sessions.size ? (row.converted.size / row.sessions.size) * 100 : 0,
        revenue: row.revenue,
      })).sort((a, b) => b.revenue - a.revenue),
    },
    regions: [...regions.entries()].map(([name, value]) => ({
      name,
      buyers: value.buyers.size,
      revenue: value.revenue,
    })).sort((a, b) => b.revenue - a.revenue).slice(0, 10),
    customerTypes: {
      firstTime: { customers: firstTimeUsers.size, revenue: customerTypeRevenue.firstTime },
      returning: { customers: repeatUsers.size, revenue: customerTypeRevenue.returning },
    },
    customers: {
      new: firstTimeUsers.size,
      returning: repeatUsers.size,
      lifetimeValue: lifetimeValue.size
        ? [...lifetimeValue.values()].reduce((sum, value) => sum + value, 0) / lifetimeValue.size
        : 0,
      lifetimeValueCustomers: lifetimeValue.size,
    },
    products: {
      topSelling: [...productRows].sort((a, b) => b.unitsSold - a.unitsSold).slice(0, 10),
      underperforming: productRows.filter((product) => product.views > 0 && product.unitsSold === 0).sort((a, b) => b.views - a.views).slice(0, 10),
      inventory: productRows,
      returns: productRows.filter((product) => product.returnedUnits > 0).sort((a, b) => b.returnRate - a.returnRate).slice(0, 10),
      returnReasons: [...reasonCounts.entries()].map(([reason, quantity]) => ({ reason, quantity })).sort((a, b) => b.quantity - a.quantity),
    },
    funnel,
    carts: {
      abandonedCount: abandonedCarts.length,
      potentialRevenue: abandonedPotentialRevenue,
      remindersSent,
      recovered: remindersRecovered,
      recoveryRate: remindersSent ? (remindersRecovered / remindersSent) * 100 : 0,
    },
    costRecords: delivered.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      shippingCost: order.shippingCost == null ? null : toNumber(order.shippingCost),
      discount: order.discount == null ? null : toNumber(order.discount),
      items: order.items.map((item: any) => ({
        id: item.id,
        name: item.productName ?? item.name,
        quantity: item.quantity,
        unitCost: item.unitCost == null ? null : toNumber(item.unitCost),
      })),
    })),
    sessions: sessions.size,
  };
};

export const registerAnalyticsRoutes = (router: Router, store: Store) => {
  router.post("/api/analytics/events", async (req: Request, res: Response) => {
    const body = req.body ?? {};
    if (body.consent !== true) {
      return res.status(403).json({ error: "Analytics consent is required." });
    }
    const eventType = stringField(body.eventType, 40);
    const visitorId = stringField(body.visitorId, 80);
    const sessionId = stringField(body.sessionId, 80);
    const path = stringField(body.path, 512);
    if (
      !eventTypes.has(eventType) ||
      !/^[a-zA-Z0-9_-]{8,80}$/.test(visitorId) ||
      !/^[a-zA-Z0-9_-]{8,80}$/.test(sessionId) ||
      !path.startsWith("/")
    ) {
      return res.status(400).json({ error: "Invalid analytics event." });
    }

    const source = stringField(body.source, 120) || undefined;
    const medium = stringField(body.medium, 120) || undefined;
    const campaign = stringField(body.campaign, 160) || undefined;
    const referrer = stringField(body.referrer, 255) || undefined;
    const productSlug = stringField(body.productSlug, 180);
    const orderId = stringField(body.orderId, 120) || undefined;
    const userId = String(req.headers["x-user-id"] ?? "");

    const useDatabase = await isDatabaseReady();
    if (!useDatabase && databaseUnavailable()) {
      return res.status(503).json({ error: "Analytics storage is unavailable. Please try again." });
    }
    if (useDatabase) {
      if (eventType === "purchase") {
        if (!userId || !orderId) {
          return res.status(400).json({ error: "Purchase events require a signed-in order." });
        }
        const order = await prisma.order.findFirst({
          where: {
            id: orderId,
            userId,
            status: { notIn: ["CANCELLED", "REFUNDED"] },
            paymentStatus: { not: "REFUNDED" },
          },
          select: { id: true },
        });
        if (!order) return res.status(400).json({ error: "Order not found for this account." });
      } else if (orderId) {
        return res.status(400).json({ error: "Only purchase events can include an order." });
      }
      const product = productSlug
        ? await prisma.product.findUnique({ where: { slug: productSlug }, select: { id: true } })
        : null;
      await prisma.analyticsEvent.create({
        data: {
          visitorId,
          sessionId,
          eventType,
          path,
          productId: product?.id ?? (stringField(body.productId, 120) || null),
          orderId,
          source,
          medium,
          campaign,
          referrer,
        },
      });
    } else {
      if (eventType === "purchase") {
        if (!userId || !orderId) {
          return res.status(400).json({ error: "Purchase events require a signed-in order." });
        }
        const order = store.orders.find((entry) =>
          entry.id === orderId &&
          entry.userId === userId &&
          !["cancelled", "refunded"].includes(entry.status) &&
          entry.paymentStatus !== "refunded",
        );
        if (!order) return res.status(400).json({ error: "Order not found for this account." });
      } else if (orderId) {
        return res.status(400).json({ error: "Only purchase events can include an order." });
      }
      const product = productSlug
        ? store.products.find((entry) => entry.slug === productSlug)
        : undefined;
      store.analyticsEvents.push({
        id: randomUUID(),
        visitorId,
        sessionId,
        eventType,
        path,
        productId: (product?.id ?? stringField(body.productId, 120)) || undefined,
        orderId,
        source,
        medium,
        campaign,
        referrer,
        createdAt: new Date().toISOString(),
      });
    }
    return res.status(202).json({ accepted: true });
  });

  router.get("/api/admin/analytics", async (req: Request, res: Response) => {
    const useDatabase = await isDatabaseReady();
    if (!useDatabase && databaseUnavailable()) {
      return res.status(503).json({ error: "Analytics storage is unavailable. Please try again." });
    }
    if (!(await isAdminRequest(req, store, useDatabase))) {
      return res.status(403).json({ error: "Administrator access required" });
    }

    const range = dateRange(req);
    if (!range) return res.status(400).json({ error: "Choose a valid date range of up to 366 days." });
    const interval = stringField(req.query.interval, 20);
    const selectedInterval = intervals.has(interval) ? interval : range.days <= 1 ? "hourly" : "daily";

    if (useDatabase) {
      const excludedStatuses: Array<"CANCELLED" | "REFUNDED"> = ["CANCELLED", "REFUNDED"];
      const validWhere = (from: Date, to: Date) => ({
        createdAt: { gte: from, lt: to },
        status: { notIn: excludedStatuses },
        paymentStatus: { not: "REFUNDED" as const },
      });
      const [orders, previousOrders, events, previousEvents, allDeliveredOrders, products, returns, reminders, carts] = await Promise.all([
        prisma.order.findMany({ where: validWhere(range.from, range.to), include: { items: true }, orderBy: { createdAt: "asc" } }),
        prisma.order.findMany({ where: validWhere(range.previousFrom, range.previousTo), include: { items: true } }),
        prisma.analyticsEvent.findMany({ where: { createdAt: { gte: range.from, lt: range.to } } }),
        prisma.analyticsEvent.findMany({ where: { createdAt: { gte: range.previousFrom, lt: range.previousTo } } }),
        prisma.order.findMany({
          where: { status: "DELIVERED", paymentStatus: { not: "REFUNDED" }, createdAt: { lt: range.to } },
          select: { id: true, userId: true, createdAt: true, subtotal: true },
        }),
        prisma.product.findMany({ include: { category: true, images: true }, orderBy: { name: "asc" } }),
        prisma.productReturn.findMany({
          where: {
            createdAt: { gte: range.from, lt: range.to },
            order: {
              status: "DELIVERED",
              createdAt: { gte: range.from, lt: range.to },
            },
          },
          include: { orderItem: { select: { productId: true } } },
        }),
        prisma.cartReminder.findMany({ where: { sentAt: { gte: range.from, lt: range.to } } }),
        prisma.cart.findMany({
          where: {
            updatedAt: { gte: range.from, lt: range.to, lte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
            items: { some: {} },
            user: { marketingOptIn: true },
          },
          include: { items: true },
        }),
      ]);
      const abandonedProductIds = [...new Set(carts.flatMap((cart) => cart.items.map((item) => item.productId)))];
      const abandonedProducts = abandonedProductIds.length
        ? await prisma.product.findMany({
            where: { id: { in: abandonedProductIds } },
            select: { id: true, price: true },
          })
        : [];
      const abandonedProductPrices = new Map(
        abandonedProducts.map((product) => [product.id, Number(product.price)]),
      );
      const abandonedCarts = carts.map((cart) => ({
        ...cart,
        items: cart.items.map((item) => ({
          ...item,
          product: { price: abandonedProductPrices.get(item.productId) ?? 0 },
        })),
      }));
      return res.json(summarize({
        range,
        interval: selectedInterval,
        orders: orders as any[],
        previousOrders: previousOrders as any[],
        events: events as any[],
        previousEvents: previousEvents as any[],
        allDeliveredOrders: allDeliveredOrders as any[],
        products: products as any[],
        returns: returns as any[],
        reminders: reminders as any[],
        abandonedCarts: abandonedCarts as any[],
      }));
    }

    const isInRange = (createdAt: string | Date, from: Date, to: Date) => {
      const time = new Date(createdAt).getTime();
      return time >= from.getTime() && time < to.getTime();
    };
    const orders = store.orders.filter((order) =>
      isInRange(order.createdAt, range.from, range.to) &&
      !["cancelled", "refunded"].includes(order.status.toLowerCase()) &&
      order.paymentStatus !== "refunded",
    ).map((order) => ({
      ...order,
      items: order.items.map((item) => ({
        ...item,
        unitPrice: item.price,
        totalPrice: item.price * item.quantity,
      })),
    }));
    const previousOrders = store.orders.filter((order) =>
      isInRange(order.createdAt, range.previousFrom, range.previousTo) &&
      !["cancelled", "refunded"].includes(order.status.toLowerCase()) &&
      order.paymentStatus !== "refunded",
    );
    const events = store.analyticsEvents.filter((event) => isInRange(event.createdAt, range.from, range.to));
    const previousEvents = store.analyticsEvents.filter((event) => isInRange(event.createdAt, range.previousFrom, range.previousTo));
    const allDeliveredOrders = store.orders.filter((order) =>
      order.status === "delivered" &&
      order.paymentStatus !== "refunded" &&
      new Date(order.createdAt) < range.to,
    );
    const returned = store.returns.filter((entry) =>
      isInRange(entry.createdAt, range.from, range.to) &&
      store.orders.some((order) =>
        order.id === entry.orderId &&
        order.status === "delivered" &&
        isInRange(order.createdAt, range.from, range.to),
      ),
    ).map((entry) => ({
      ...entry,
      orderItem: store.orders.flatMap((order) => order.items).find((item) => item.id === entry.orderItemId),
    }));
    return res.json(summarize({
      range,
      interval: selectedInterval,
      orders,
      previousOrders,
      events,
      previousEvents,
      allDeliveredOrders,
      products: store.products,
      returns: returned,
      reminders: store.cartReminders.filter((entry) => entry.sentAt && isInRange(entry.sentAt, range.from, range.to)),
      abandonedCarts: [],
    }));
  });

  router.patch("/api/admin/analytics/orders/:id/costs", async (req: Request, res: Response) => {
    const useDatabase = await isDatabaseReady();
    if (!useDatabase && databaseUnavailable()) {
      return res.status(503).json({ error: "Analytics storage is unavailable. Please try again." });
    }
    if (!(await isAdminRequest(req, store, useDatabase))) {
      return res.status(403).json({ error: "Administrator access required" });
    }

    const orderId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { shippingCost, discount, items } = req.body ?? {};
    if (
      shippingCost !== undefined &&
      shippingCost !== null &&
      (!Number.isFinite(Number(shippingCost)) || Number(shippingCost) < 0)
    ) {
      return res.status(400).json({ error: "Shipping cost must be a non-negative number." });
    }
    if (
      discount !== undefined &&
      discount !== null &&
      (!Number.isFinite(Number(discount)) || Number(discount) < 0)
    ) {
      return res.status(400).json({ error: "Discount must be a non-negative number." });
    }
    if (items !== undefined && (!Array.isArray(items) || items.length > 100)) {
      return res.status(400).json({ error: "Order item costs must be a valid list." });
    }
    const itemCosts: Array<{ id: string; unitCost: number | null }> = [];
    for (const item of items ?? []) {
      if (
        !item ||
        typeof item.id !== "string" ||
        item.id.length > 120 ||
        (item.unitCost !== null &&
          (!Number.isFinite(Number(item.unitCost)) || Number(item.unitCost) < 0))
      ) {
        return res.status(400).json({ error: "Each item needs an id and a non-negative unit cost." });
      }
      itemCosts.push({ id: item.id, unitCost: item.unitCost === null ? null : Number(item.unitCost) });
    }
    if (shippingCost === undefined && discount === undefined && itemCosts.length === 0) {
      return res.status(400).json({ error: "Provide discount, shipping cost, or at least one item cost." });
    }

    if (useDatabase) {
      const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: { items: { select: { id: true, productName: true } } },
      });
      if (!order) return res.status(404).json({ error: "Order not found." });
      if (order.status !== "DELIVERED") {
        return res.status(409).json({ error: "Costs can only be recorded for delivered orders." });
      }
      if (itemCosts.some((cost) => !order.items.some((item) => item.id === cost.id))) {
        return res.status(400).json({ error: "An item does not belong to this order." });
      }
      await prisma.$transaction(async (tx) => {
        if (shippingCost !== undefined) {
          await tx.order.update({
            where: { id: orderId },
            data: { shippingCost: shippingCost === null ? null : Number(shippingCost) },
          });
        }
        if (discount !== undefined) {
          await tx.order.update({
            where: { id: orderId },
            data: { discount: discount === null ? null : Number(discount) },
          });
        }
        for (const item of itemCosts) {
          await tx.orderItem.update({
            where: { id: item.id },
            data: { unitCost: item.unitCost },
          });
        }
      });
      return res.json({ saved: true });
    }

    const order = store.orders.find((entry) => entry.id === orderId);
    if (!order) return res.status(404).json({ error: "Order not found." });
    if (order.status !== "delivered") {
      return res.status(409).json({ error: "Costs can only be recorded for delivered orders." });
    }
    if (itemCosts.some((cost) => !order.items.some((item) => item.id === cost.id))) {
      return res.status(400).json({ error: "An item does not belong to this order." });
    }
    if (shippingCost !== undefined) {
      order.shippingCost = shippingCost === null ? null : Number(shippingCost);
    }
    if (discount !== undefined) {
      order.discount = discount === null ? null : Number(discount);
    }
    for (const cost of itemCosts) {
      const item = order.items.find((entry) => entry.id === cost.id);
      if (item) item.unitCost = cost.unitCost;
    }
    return res.json({ saved: true });
  });

  router.post("/api/admin/analytics/returns", async (req: Request, res: Response) => {
    const useDatabase = await isDatabaseReady();
    if (!useDatabase && databaseUnavailable()) {
      return res.status(503).json({ error: "Analytics storage is unavailable. Please try again." });
    }
    if (!(await isAdminRequest(req, store, useDatabase))) {
      return res.status(403).json({ error: "Administrator access required" });
    }
    const orderId = stringField(req.body?.orderId, 120);
    const orderItemId = stringField(req.body?.orderItemId, 120);
    const quantity = Number(req.body?.quantity);
    const reason = stringField(req.body?.reason, 160);
    if (!orderId || !orderItemId || !Number.isInteger(quantity) || quantity <= 0 || !reason) {
      return res.status(400).json({ error: "Choose an order item, positive quantity, and return reason." });
    }

    if (useDatabase) {
      const result = await prisma.$transaction(async (tx) => {
        const orderItem = await tx.orderItem.findFirst({
          where: { id: orderItemId, orderId, order: { status: "DELIVERED" } },
          select: { id: true, quantity: true },
        });
        if (!orderItem) return "missing" as const;
        const recorded = await tx.productReturn.aggregate({
          where: { orderItemId },
          _sum: { quantity: true },
        });
        if ((recorded._sum.quantity ?? 0) + quantity > orderItem.quantity) return "exceeds" as const;
        await tx.productReturn.create({ data: { orderId, orderItemId, quantity, reason } });
        return "saved" as const;
      }, { isolationLevel: "Serializable" });
      if (result === "missing") return res.status(404).json({ error: "Delivered order item not found." });
      if (result === "exceeds") return res.status(409).json({ error: "Returned quantity exceeds the purchased quantity." });
      return res.status(201).json({ saved: true });
    }

    const order = store.orders.find((entry) => entry.id === orderId && entry.status === "delivered");
    const orderItem = order?.items.find((entry) => entry.id === orderItemId);
    if (!order || !orderItem) return res.status(404).json({ error: "Delivered order item not found." });
    const returnedQuantity = store.returns
      .filter((entry) => entry.orderItemId === orderItemId)
      .reduce((sum, entry) => sum + entry.quantity, 0);
    if (returnedQuantity + quantity > orderItem.quantity) {
      return res.status(409).json({ error: "Returned quantity exceeds the purchased quantity." });
    }
    store.returns.push({
      id: randomUUID(),
      orderId,
      orderItemId,
      quantity,
      reason,
      createdAt: new Date().toISOString(),
    });
    return res.status(201).json({ saved: true });
  });
};

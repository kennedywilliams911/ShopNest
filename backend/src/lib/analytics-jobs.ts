import { randomUUID } from "node:crypto";
import { env } from "../config/env.js";
import { isSmtpConfigured, sendCartReminderEmail } from "./email.js";
import { prisma } from "./prisma.js";
import { isDatabaseReady, type Store } from "./store.js";

const REMINDER_DELAY_MS = 24 * 60 * 60 * 1000;
const REMINDER_INTERVAL_MS = 15 * 60 * 1000;

export async function runCartReminderJob(store: Store, now = new Date()) {
  if (!isSmtpConfigured()) return;

  const cutoff = new Date(now.getTime() - REMINDER_DELAY_MS);
  const useDatabase = await isDatabaseReady();
  if (!useDatabase && process.env.DATABASE_URL?.trim() &&
      process.env.NODE_ENV !== "test" && process.env.VITEST !== "true") {
    throw new Error("Cart reminder storage is unavailable.");
  }
  if (useDatabase) {
    const carts = await prisma.cart.findMany({
      where: {
        updatedAt: { lte: cutoff },
        items: { some: {} },
        user: { marketingOptIn: true },
      },
      include: {
        user: { select: { email: true } },
        items: { select: { productId: true, quantity: true } },
      },
    });
    const productIds = [...new Set(carts.flatMap((cart) => cart.items.map((item) => item.productId)))];
    const products = productIds.length
      ? await prisma.product.findMany({
          where: { id: { in: productIds } },
          select: { id: true, price: true },
        })
      : [];
    const prices = new Map(products.map((product) => [product.id, Number(product.price)]));

    for (const cart of carts) {
      const potentialRevenue = cart.items.reduce(
        (sum, item) => sum + (prices.get(item.productId) ?? 0) * item.quantity,
        0,
      );
      const reminder = await prisma.cartReminder.upsert({
        where: {
          userId_cartUpdatedAt: {
            userId: cart.userId,
            cartUpdatedAt: cart.updatedAt,
          },
        },
        update: {},
        create: {
          userId: cart.userId,
          cartId: cart.id,
          cartUpdatedAt: cart.updatedAt,
          potentialRevenue,
        },
      });
      if (reminder.sentAt || reminder.recoveredAt) continue;

      try {
        const cartUrl = new URL("/cart", env.frontendOrigin);
        cartUrl.searchParams.set("reminder", reminder.id);
        cartUrl.searchParams.set("utm_source", "email");
        cartUrl.searchParams.set("utm_medium", "email");
        cartUrl.searchParams.set("utm_campaign", "abandoned_cart_reminder");
        await sendCartReminderEmail(cart.user.email, cartUrl.toString(), potentialRevenue);
        await prisma.cartReminder.update({
          where: { id: reminder.id },
          data: { sentAt: now, potentialRevenue },
        });
      } catch (error) {
        console.error(
          "[Analytics] Cart reminder delivery failed:",
          error instanceof Error ? error.message : String(error),
        );
      }
    }
    return;
  }

  for (const cart of store.carts) {
    if (!cart.updatedAt || new Date(cart.updatedAt) > cutoff || !cart.items.length) continue;
    const user = store.users.find((entry) => entry.id === cart.userId && entry.marketingOptIn === true);
    if (!user) continue;

    const existing = store.cartReminders.find(
      (entry) => entry.userId === cart.userId && entry.cartUpdatedAt === cart.updatedAt,
    );
    if (existing?.sentAt || existing?.recoveredAt) continue;
    const reminder = existing ?? {
      id: randomUUID(),
      userId: cart.userId,
      cartId: cart.userId,
      cartUpdatedAt: cart.updatedAt,
      potentialRevenue: 0,
      createdAt: now.toISOString(),
    };
    if (!existing) store.cartReminders.push(reminder);

    const potentialRevenue = cart.items.reduce((sum, item) => {
      const product = store.products.find((entry) => entry.id === item.productId);
      return sum + (product?.salePrice ?? product?.price ?? item.price) * item.quantity;
    }, 0);
    try {
      const cartUrl = new URL("/cart", env.frontendOrigin);
      cartUrl.searchParams.set("reminder", reminder.id);
      cartUrl.searchParams.set("utm_source", "email");
      cartUrl.searchParams.set("utm_medium", "email");
      cartUrl.searchParams.set("utm_campaign", "abandoned_cart_reminder");
      await sendCartReminderEmail(user.email, cartUrl.toString(), potentialRevenue);
      reminder.potentialRevenue = potentialRevenue;
      reminder.sentAt = now.toISOString();
    } catch (error) {
      console.error(
        "[Analytics] Cart reminder delivery failed:",
        error instanceof Error ? error.message : String(error),
      );
    }
  }
}

export function startCartReminderScheduler(store: Store) {
  if (!isSmtpConfigured()) {
    console.info("[Analytics] Cart reminders are disabled because SMTP is not configured.");
    return () => undefined;
  }

  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await runCartReminderJob(store);
    } catch (error) {
      console.error(
        "[Analytics] Cart reminder job failed:",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      running = false;
    }
  };
  void run();
  const timer = setInterval(() => void run(), REMINDER_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}

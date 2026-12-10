import { beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "sk_test_unit_secret";
const { sendPasswordResetEmailMock, sendCartReminderEmailMock } = vi.hoisted(() => {
  process.env.DATABASE_URL = "";
  process.env.PAYSTACK_SECRET_KEY = "sk_test_unit_secret";
  process.env.JWT_SECRET = "unit-test-jwt-secret-unit-test-jwt";
  process.env.APP_BASE_URL = "http://localhost:3000";
  process.env.SMTP_HOST = "smtp.example.test";
  process.env.SMTP_FROM = "ShopNest <no-reply@example.test>";
  return {
    sendPasswordResetEmailMock: vi.fn(async () => undefined),
    sendCartReminderEmailMock: vi.fn(async () => undefined),
  };
});

vi.mock("./lib/email.js", () => ({
  isSmtpConfigured: () => true,
  sendPasswordResetEmail: sendPasswordResetEmailMock,
  sendCartReminderEmail: sendCartReminderEmailMock,
}));

vi.mock("./lib/paystack.js", async (orig) => ({
  ...(await orig<typeof import("./lib/paystack.js")>()),
  initializeTransaction: vi.fn(async (p: { reference: string }) => ({
    authorization_url: "https://checkout.paystack.com/abc",
    reference: p.reference,
  })),
  verifyTransaction: vi.fn(),
}));

import crypto from "node:crypto";
import path from "node:path";
import { rm } from "node:fs/promises";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "./app.js";
import { createMemoryStore } from "./lib/store.js";
import { isUploadedImageUrl, uploadsDirectory } from "./lib/uploads.js";
import { sendPasswordResetEmail } from "./lib/email.js";
import { sendCartReminderEmail } from "./lib/email.js";
import { runCartReminderJob } from "./lib/analytics-jobs.js";
import { initializeTransaction, verifyTransaction } from "./lib/paystack.js";
import { isPlatformAdmin, toPublicRole } from "./lib/roles.js";

const PW = "StrongPass123!";

const ADDRESS = {
  recipientName: "Ada Obi",
  phone: "08031234567",
  state: "Lagos",
  city: "Ikeja",
  streetAddress: "12 Allen Avenue",
};

const EMPTY_SOCIAL_LINKS = {
  facebookUrl: "",
  youtubeUrl: "",
  tiktokUrl: "",
  instagramUrl: "",
  twitterUrl: "",
};

const register = (
  app: ReturnType<typeof createApp>,
  email: string,
  extra = {},
) =>
  request(app)
    .post("/api/auth/register")
    .send({ name: "Test", email, password: PW, ...extra });

const login = async (app: ReturnType<typeof createApp>, email: string) => {
  const res = await request(app)
    .post("/api/auth/login")
    .send({ email, password: PW })
    .expect(200);
  return { token: res.body.token as string, user: res.body.user };
};

const makeStoreWithAdmin = async () => {
  const store = createMemoryStore();
  store.users.push({
    id: "admin-test",
    name: "Admin",
    email: "root@example.com",
    passwordHash: await bcrypt.hash(PW, 4),
    role: "super_admin",
  });
  return store;
};

beforeEach(() => vi.clearAllMocks());

describe("platform roles", () => {
  it("limits platform access to super administrators", () => {
    expect(isPlatformAdmin("super_admin")).toBe(true);
    expect(isPlatformAdmin("admin")).toBe(false);
    expect(toPublicRole("SUPER_ADMIN")).toBe("super_admin");
    expect(toPublicRole("ADMIN")).toBe("customer");
  });
});

describe("customer product reviews", () => {
  it("requires a signed-in customer and publishes validated ratings and feedback", async () => {
    const app = createApp();
    const slug = "markethub-x12-smartphone";

    await request(app)
      .post(`/api/products/${slug}/reviews`)
      .send({ rating: 5, comment: "Excellent product" })
      .expect(401);

    await register(app, "reviewer@example.com").expect(201);
    const { token } = await login(app, "reviewer@example.com");
    const auth = { Authorization: `Bearer ${token}` };

    await request(app)
      .post(`/api/products/${slug}/reviews`)
      .set(auth)
      .send({ rating: 6, comment: "Invalid rating" })
      .expect(400);

    const created = await request(app)
      .post(`/api/products/${slug}/reviews`)
      .set(auth)
      .send({ rating: 5, title: "Great quality", comment: "Works exactly as expected." })
      .expect(201);
    expect(created.body.review).toMatchObject({
      name: "Test",
      rating: 5,
      title: "Great quality",
      comment: "Works exactly as expected.",
    });
    expect(created.body.rating).toEqual({ count: 1, average: 5 });

    await request(app)
      .post(`/api/products/${slug}/reviews`)
      .set(auth)
      .send({ title: "Updated headline", comment: "Feedback without changing my rating" })
      .expect(201);

    const ownReview = await request(app)
      .get(`/api/products/${slug}/reviews/mine`)
      .set(auth)
      .expect(200);
    expect(ownReview.body.review).toMatchObject({
      id: created.body.review.id,
      rating: 5,
    });

    const listed = await request(app)
      .get(`/api/products/${slug}/reviews`)
      .expect(200);
    expect(listed.body.reviews).toHaveLength(1);
    expect(listed.body.rating).toEqual({ count: 1, average: 5 });

    const catalog = await request(app)
      .get("/api/products?limit=100")
      .expect(200);
    expect(
      catalog.body.products.find(
        (product: { slug: string }) => product.slug === slug,
      ).rating,
    ).toEqual({ count: 1, average: 5 });

    await register(app, "another-reviewer@example.com").expect(201);
    const anotherReviewer = await login(app, "another-reviewer@example.com");
    await request(app)
      .post(`/api/products/${slug}/reviews`)
      .set("Authorization", `Bearer ${anotherReviewer.token}`)
      .send({ rating: 4, comment: "Helpful product." })
      .expect(201);
  });
});

describe("marketplace API", () => {
  it("returns selected homepage products independently of catalog pagination", async () => {
    const store = createMemoryStore();
    const selectedProduct = store.products.find(
      (product) => product.showInPickedForToday,
    );
    if (!selectedProduct) throw new Error("Expected a seeded homepage pick.");

    store.products.unshift(
      ...Array.from({ length: 101 }, (_, index) => ({
        ...selectedProduct,
        id: `unselected-${index}`,
        slug: `unselected-${index}`,
        showInPickedForToday: false,
        showInDealsWorthGrabbing: false,
      })),
    );

    const app = createApp(store);
    const catalogPage = await request(app)
      .get("/api/products?limit=100")
      .expect(200);
    expect(
      catalogPage.body.products.some(
        (product: { id: string }) => product.id === selectedProduct.id,
      ),
    ).toBe(false);

    const homepageProducts = await request(app)
      .get("/api/products?homepage=true")
      .expect(200);
    expect(
      homepageProducts.body.products.some(
        (product: { id: string }) => product.id === selectedProduct.id,
      ),
    ).toBe(true);
    expect(
      homepageProducts.body.products.every(
        (product: { showInPickedForToday?: boolean; showInDealsWorthGrabbing?: boolean }) =>
          product.showInPickedForToday || product.showInDealsWorthGrabbing,
      ),
    ).toBe(true);
  });

  it("collects consented analytics and only advances the funnel in order", async () => {
    const store = await makeStoreWithAdmin();
    const app = createApp(store);
    await register(app, "funnel@example.com").expect(201);
    const { token: customerToken, user } = await login(app, "funnel@example.com");
    const { token: adminToken } = await login(app, "root@example.com");
    store.orders.push({
      id: "analytics-order",
      orderNumber: "SN-ANALYTICS",
      userId: user.id,
      items: [],
      createdAt: new Date().toISOString(),
      subtotal: 100,
      shipping: 0,
      tax: 0,
      total: 100,
      status: "pending",
      paymentStatus: "pending",
      paymentMethod: "PAY_ON_DELIVERY",
    });

    const sendEvent = (eventType: string, sessionId: string, authToken?: string) =>
      request(app)
        .post("/api/analytics/events")
        .set(authToken ? "Authorization" : "x-test", authToken ? `Bearer ${authToken}` : "")
        .send({
          consent: true,
          eventType,
          visitorId: "visitor_123456",
          sessionId,
          path: "/products/example",
          ...(eventType === "purchase" ? { orderId: "analytics-order" } : {}),
        });

    await request(app)
      .post("/api/analytics/events")
      .send({ eventType: "page_view", visitorId: "visitor_123456", sessionId: "session-0001", path: "/" })
      .expect(403);
    await sendEvent("page_view", "session-0001").expect(202);
    await sendEvent("product_view", "session-0001").expect(202);
    await sendEvent("add_to_cart", "session-0001").expect(202);
    await sendEvent("checkout_start", "session-0001").expect(202);
    await sendEvent("purchase", "session-0001", customerToken).expect(202);
    await sendEvent("page_view", "session-0002").expect(202);
    await sendEvent("add_to_cart", "session-0002").expect(202);

    const today = new Date().toISOString().slice(0, 10);
    const analytics = await request(app)
      .get(`/api/admin/analytics?from=${today}&to=${today}&interval=daily`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);
    expect(analytics.body.funnel.map((stage: { sessions: number }) => stage.sessions))
      .toEqual([2, 1, 1, 1, 1]);
    expect(store.analyticsEvents).toHaveLength(7);
    expect(store.analyticsEvents.some((event) => "userId" in event)).toBe(false);
  });

  it("records delivered-order costs and prevents excess return quantities", async () => {
    const store = await makeStoreWithAdmin();
    const app = createApp(store);
    await register(app, "costs@example.com").expect(201);
    const { user } = await login(app, "costs@example.com");
    const { token: adminToken } = await login(app, "root@example.com");
    store.orders.push({
      id: "costed-order",
      orderNumber: "SN-COSTED",
      userId: user.id,
      items: [{
        id: "costed-item",
        productId: "prod-1",
        name: "Costed product",
        price: 100,
        quantity: 1,
      }],
      createdAt: new Date().toISOString(),
      subtotal: 100,
      shipping: 0,
      tax: 10,
      total: 110,
      status: "delivered",
      paymentStatus: "success",
      paymentMethod: "PAY_ON_DELIVERY",
    });

    await request(app)
      .patch("/api/admin/analytics/orders/costed-order/costs")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ shippingCost: 50, items: [{ id: "costed-item", unitCost: 20 }] })
      .expect(200);
    const today = new Date().toISOString().slice(0, 10);
    const incompleteAnalytics = await request(app)
      .get(`/api/admin/analytics?from=${today}&to=${today}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);
    expect(incompleteAnalytics.body.kpis.netProfit.value).toBeNull();
    await request(app)
      .patch("/api/admin/analytics/orders/costed-order/costs")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ discount: 0 })
      .expect(200);
    await request(app)
      .post("/api/admin/analytics/returns")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ orderId: "costed-order", orderItemId: "costed-item", quantity: 1, reason: "Damaged" })
      .expect(201);
    await request(app)
      .post("/api/admin/analytics/returns")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ orderId: "costed-order", orderItemId: "costed-item", quantity: 1, reason: "Damaged" })
      .expect(409);

    const analytics = await request(app)
      .get(`/api/admin/analytics?from=${today}&to=${today}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);
    expect(analytics.body.kpis.netProfit.value).toBe(20);
    expect(analytics.body.products.returns[0]).toMatchObject({ returnedUnits: 1, returnRate: 100 });
  });

  it("sends a single 24-hour cart reminder only to opted-in customers", async () => {
    const store = createMemoryStore();
    const app = createApp(store);
    await register(app, "reminder@example.com", { marketingOptIn: true }).expect(201);
    const { user } = await login(app, "reminder@example.com");
    await register(app, "no-reminder@example.com").expect(201);
    const { user: optedOutUser } = await login(app, "no-reminder@example.com");
    const staleAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    store.carts.push({
      userId: user.id,
      updatedAt: staleAt,
      items: [{ productId: "prod-1", name: "Phone", price: 100, quantity: 1 }],
    }, {
      userId: optedOutUser.id,
      updatedAt: staleAt,
      items: [{ productId: "prod-1", name: "Phone", price: 100, quantity: 1 }],
    });

    await runCartReminderJob(store);
    await runCartReminderJob(store);

    expect(vi.mocked(sendCartReminderEmail)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendCartReminderEmail).mock.calls[0]?.[1]).toContain("utm_campaign=abandoned_cart_reminder");
    expect(store.cartReminders[0]).toMatchObject({ userId: user.id, potentialRevenue: 1530000 });
    expect(store.cartReminders[0]?.sentAt).toBeTruthy();
  });

  it("allows reminder opt-in from the profile and tracks recovered carts", async () => {
    const store = createMemoryStore();
    const app = createApp(store);
    await register(app, "recovery@example.com").expect(201);
    const { token, user } = await login(app, "recovery@example.com");
    const auth = { Authorization: `Bearer ${token}` };

    await request(app)
      .patch("/api/profile/marketing-opt-in")
      .set(auth)
      .send({ marketingOptIn: true })
      .expect(200, { marketingOptIn: true });
    expect(store.users.find((entry) => entry.id === user.id)?.marketingOptIn).toBe(true);

    const reminder = {
      id: "reminder-recovery-1",
      userId: user.id,
      cartId: user.id,
      cartUpdatedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      potentialRevenue: 100,
      sentAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    };
    store.cartReminders.push(reminder);
    store.carts.push({
      userId: user.id,
      updatedAt: new Date().toISOString(),
      items: [{ productId: "prod-1", name: "Phone", price: 100, quantity: 1 }],
    });

    await request(app)
      .post("/api/checkout")
      .set(auth)
      .send({
        address: ADDRESS,
        paymentMethod: "PAY_ON_DELIVERY",
        cartReminderId: reminder.id,
      })
      .expect(201);
    expect(store.cartReminders[0]?.recoveredAt).toBeTruthy();
  });

  it("counts only delivered orders in administrator total sales", async () => {
    const store = await makeStoreWithAdmin();
    store.orders.push(
      {
        id: "order-delivered",
        orderNumber: "SN-DELIVERED",
        userId: "customer-1",
        items: [],
        createdAt: new Date().toISOString(),
        subtotal: 100,
        shipping: 0,
        tax: 0,
        total: 100,
        status: "delivered",
        paymentStatus: "success",
        paymentMethod: "PAY_BEFORE_DELIVERY",
      },
      {
        id: "order-cancelled",
        orderNumber: "SN-CANCELLED",
        userId: "customer-1",
        items: [],
        createdAt: new Date().toISOString(),
        subtotal: 250,
        shipping: 0,
        tax: 0,
        total: 250,
        status: "cancelled",
        paymentStatus: "failed",
        paymentMethod: "PAY_BEFORE_DELIVERY",
      },
      {
        id: "order-pending",
        orderNumber: "SN-PENDING",
        userId: "customer-1",
        items: [],
        createdAt: new Date().toISOString(),
        subtotal: 400,
        shipping: 0,
        tax: 0,
        total: 400,
        status: "pending",
        paymentStatus: "pending",
        paymentMethod: "PAY_ON_DELIVERY",
      },
    );
    const app = createApp(store);
    const { token } = await login(app, "root@example.com");
    const result = await request(app)
      .get("/api/admin/overview")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);

    expect(result.body).toMatchObject({ totalSales: 100, totalOrders: 3 });
  });

  it("lets administrators manage the public contact details", async () => {
    const app = createApp(await makeStoreWithAdmin());
    const { token } = await login(app, "root@example.com");

    await request(app)
      .get("/api/contact")
      .expect(200)
      .expect({ email: "", phone: "", ...EMPTY_SOCIAL_LINKS });
    await request(app)
      .put("/api/admin/contact")
      .send({ email: "help@example.com", phone: "+234 800 123 4567" })
      .expect(403);
    await request(app)
      .put("/api/admin/contact")
      .set("Authorization", `Bearer ${token}`)
      .send({ email: "not-an-email", phone: "08031234567" })
      .expect(400);

    await request(app)
      .put("/api/admin/contact")
      .set("Authorization", `Bearer ${token}`)
      .send({ tiktokUrl: "javascript:alert(1)" })
      .expect(400);

    const saved = await request(app)
      .put("/api/admin/contact")
      .set("Authorization", `Bearer ${token}`)
      .send({
        email: "help@example.com",
        phone: "+234 800 123 4567",
        facebookUrl: "https://facebook.com/shopnest",
        youtubeUrl: "https://youtube.com/@shopnest",
        tiktokUrl: "https://tiktok.com/@shopnest",
        instagramUrl: "https://instagram.com/shopnest",
        twitterUrl: "https://x.com/shopnest",
      })
      .expect(200);
    expect(saved.body).toEqual({
      email: "help@example.com",
      phone: "+234 800 123 4567",
      facebookUrl: "https://facebook.com/shopnest",
      youtubeUrl: "https://youtube.com/@shopnest",
      tiktokUrl: "https://tiktok.com/@shopnest",
      instagramUrl: "https://instagram.com/shopnest",
      twitterUrl: "https://x.com/shopnest",
    });
    await request(app)
      .get("/api/contact")
      .expect(200)
      .expect({
        email: "help@example.com",
        phone: "+234 800 123 4567",
        facebookUrl: "https://facebook.com/shopnest",
        youtubeUrl: "https://youtube.com/@shopnest",
        tiktokUrl: "https://tiktok.com/@shopnest",
        instagramUrl: "https://instagram.com/shopnest",
        twitterUrl: "https://x.com/shopnest",
      });
  });

  it("lists all stores with public storefront details", async () => {
    const store = createMemoryStore();
    store.stores.push(
      {
        id: "store-second",
        ownerId: "owner-second",
        name: "Second Store",
        slug: "second-store",
        logoUrl: "/uploads/second-store.png",
        description: "Second storefront",
        contactEmail: "second@example.com",
        contactPhone: "08020000002",
      },
      {
        id: "store-first",
        ownerId: "owner-first",
        name: "First Store",
        slug: "first-store",
        logoUrl: null,
        description: "First storefront",
        contactEmail: "",
        contactPhone: "",
      },
    );

    const response = await request(createApp(store))
      .get("/api/stores")
      .expect(200);

    expect(response.body.stores).toEqual([
      {
        id: "store-first",
        name: "First Store",
        slug: "first-store",
        logoUrl: null,
        description: "First storefront",
      },
      {
        id: "store-second",
        name: "Second Store",
        slug: "second-store",
        logoUrl: "/uploads/second-store.png",
        description: "Second storefront",
      },
    ]);
    await request(createApp(store))
      .get("/api/stores/second-store")
      .expect(200)
      .expect(({ body }) =>
        expect(body.store).toMatchObject({
          contactEmail: "second@example.com",
          contactPhone: "08020000002",
        }),
      );
  });

  it("serves health and catalog endpoints", async () => {
    const app = createApp();
    expect((await request(app).get("/health")).status).toBe(200);
    const categories = await request(app).get("/api/categories");
    expect(categories.status).toBe(200);
    expect(Array.isArray(categories.body.categories)).toBe(true);
    expect(categories.body.categories).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ slug: "cosmetics", name: "Cosmetics" }),
        expect.objectContaining({ slug: "furniture", name: "Furniture" }),
        expect.objectContaining({ slug: "vehicles", name: "Vehicles" }),
        expect.objectContaining({ slug: "property", name: "Property" }),
      ]),
    );

    const catalog = await request(app).get("/api/products?limit=100");
    expect(catalog.status).toBe(200);
    const counts = new Map<string, number>();
    const images = new Map<string, Set<string>>();
    const prices = new Map<string, Set<number>>();
    for (const product of catalog.body.products) {
      counts.set(product.category, (counts.get(product.category) ?? 0) + 1);
      const categoryImages = images.get(product.category) ?? new Set<string>();
      categoryImages.add(product.image);
      images.set(product.category, categoryImages);
      const categoryPrices = prices.get(product.category) ?? new Set<number>();
      categoryPrices.add(product.price);
      prices.set(product.category, categoryPrices);
    }
    for (const category of [
      "phones-and-tablets",
      "electronics",
      "fashion",
      "groceries",
      "cosmetics",
      "drinks",
      "furniture",
      "vehicles",
      "property",
    ]) {
      expect(counts.get(category)).toBeGreaterThanOrEqual(10);
      expect(images.get(category)?.size).toBeGreaterThanOrEqual(10);
      expect(prices.get(category)?.size).toBeGreaterThanOrEqual(10);
    }
  });

  it("registers a customer and returns a signed token on login", async () => {
    const app = createApp();
    const reg = await register(app, "ada@example.com").expect(201);
    expect(reg.body.user.email).toBe("ada@example.com");
    const { token } = await login(app, "ada@example.com");
    expect(token.split(".")).toHaveLength(3); // a JWT, not "dev-token-<id>"
  });

  it("loads and saves a user's profile and delivery address", async () => {
    const app = createApp();
    await register(app, "profile@example.com").expect(201);
    const { token } = await login(app, "profile@example.com");

    const initial = await request(app)
      .get("/api/profile")
      .set("Authorization", "Bearer " + token)
      .expect(200);
    expect(initial.body.user).toMatchObject({
      name: "Test",
      email: "profile@example.com",
      role: "customer",
    });
    expect(initial.body.address).toBeNull();

    const saved = await request(app)
      .put("/api/profile")
      .set("Authorization", "Bearer " + token)
      .send({
        name: "Ada Obi",
        email: "ada.profile@example.com",
        address: { ...ADDRESS, nearestBusStop: "Allen Roundabout" },
      })
      .expect(200);
    expect(saved.body.user).toMatchObject({
      name: "Ada Obi",
      email: "ada.profile@example.com",
    });
    expect(saved.body.address).toMatchObject({
      ...ADDRESS,
      nearestBusStop: "Allen Roundabout",
    });

    const reloaded = await request(app)
      .get("/api/profile")
      .set("Authorization", "Bearer " + token)
      .expect(200);
    expect(reloaded.body.user.email).toBe("ada.profile@example.com");
    expect(reloaded.body.address).toMatchObject({
      ...ADDRESS,
      nearestBusStop: "Allen Roundabout",
    });
  });

  it("rejects an email already assigned to another user", async () => {
    const app = createApp();
    await register(app, "profile-one@example.com").expect(201);
    await register(app, "profile-two@example.com").expect(201);
    const { token } = await login(app, "profile-one@example.com");

    await request(app)
      .put("/api/profile")
      .set("Authorization", "Bearer " + token)
      .send({
        name: "Test User",
        email: "profile-two@example.com",
        address: ADDRESS,
      })
      .expect(409, { error: "That email address is already in use." });
  });

  it("uploads and removes a profile picture", async () => {
    const app = createApp();
    await register(app, "avatar@example.com").expect(201);
    const { token } = await login(app, "avatar@example.com");
    const auth = { Authorization: `Bearer ${token}` };
    const image = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64")}`;

    const uploaded = await request(app)
      .post("/api/profile/avatar")
      .set(auth)
      .send({ image })
      .expect(200);
    expect(uploaded.body.avatarUrl).toMatch(/^\/uploads\/[a-f0-9-]+\.png$/);

    const profile = await request(app)
      .get("/api/profile")
      .set(auth)
      .expect(200);
    expect(profile.body.user.avatarUrl).toBe(uploaded.body.avatarUrl);

    await request(app)
      .delete("/api/profile/avatar")
      .set(auth)
      .expect(200, { avatarUrl: null });
    expect(
      (await request(app).get("/api/profile").set(auth).expect(200)).body.user
        .avatarUrl,
    ).toBeNull();
  });

  it("accepts images from the configured Cloudinary account and legacy uploads", () => {
    const previousCloudName = process.env.CLOUDINARY_CLOUD_NAME;
    process.env.CLOUDINARY_CLOUD_NAME = "shopnest-test";
    try {
      expect(
        isUploadedImageUrl(
          "https://res.cloudinary.com/shopnest-test/image/upload/v123/shopnest/product.png",
        ),
      ).toBe(true);
      expect(
        isUploadedImageUrl(
          "https://res.cloudinary.com/another-account/image/upload/v123/shopnest/product.png",
        ),
      ).toBe(false);
      expect(isUploadedImageUrl("https://example.com/product.png")).toBe(false);
      expect(isUploadedImageUrl("/uploads/legacy-product.png")).toBe(true);
    } finally {
      if (previousCloudName === undefined) {
        delete process.env.CLOUDINARY_CLOUD_NAME;
      } else {
        process.env.CLOUDINARY_CLOUD_NAME = previousCloudName;
      }
    }
  });

  it("changes a password only after verifying the current password", async () => {
    const store = createMemoryStore();
    const app = createApp(store);
    await register(app, "password@example.com").expect(201);
    const { token } = await login(app, "password@example.com");

    await request(app)
      .post("/api/auth/request-reset")
      .send({ email: "password@example.com" })
      .expect(200);
    const emailCall = vi.mocked(sendPasswordResetEmail).mock.calls[0];
    expect(emailCall).toBeDefined();
    const resetToken = new URL(emailCall![1]).searchParams.get("token");
    expect(resetToken).toBeTruthy();

    await request(app)
      .post("/api/profile/password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: "incorrect", newPassword: "NewSecurePass123!" })
      .expect(403, { error: "Your current password is incorrect." });
    await request(app)
      .post("/api/profile/password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: PW, newPassword: "NewSecurePass123!" })
      .expect(200);
    expect(store.passwordResetTokens).toHaveLength(0);
    await request(app)
      .post("/api/auth/reset-password")
      .send({ token: resetToken, password: "StaleResetPass123!" })
      .expect(400);

    await request(app)
      .post("/api/auth/login")
      .send({ email: "password@example.com", password: PW })
      .expect(401);
    await request(app)
      .post("/api/auth/login")
      .send({ email: "password@example.com", password: "NewSecurePass123!" })
      .expect(200);
  }, 15000);

  it("requests and consumes a one-time password reset link", async () => {
    const store = createMemoryStore();
    const app = createApp(store);
    await register(app, "reset@example.com").expect(201);

    await request(app)
      .post("/api/auth/request-reset")
      .send({ email: " RESET@example.com " })
      .expect(200, {
        success: true,
        message:
          "If an account exists for that email, password reset instructions will be sent.",
      });

    const emailCall = vi.mocked(sendPasswordResetEmail).mock.calls[0];
    expect(emailCall).toBeDefined();
    const token = new URL(emailCall![1]).searchParams.get("token");
    expect(token).toBeTruthy();
    expect(store.passwordResetTokens[0]?.tokenHash).not.toBe(token);

    await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: "short" })
      .expect(400);

    await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: "NewSecurePass123!" })
      .expect(200, {
        success: true,
        message: "Password reset successfully. You can now sign in.",
      });

    expect(store.passwordResetTokens).toHaveLength(0);
    await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: "AnotherSecurePass123!" })
      .expect(400);
    await request(app)
      .post("/api/auth/login")
      .send({ email: "reset@example.com", password: PW })
      .expect(401);
    await request(app)
      .post("/api/auth/login")
      .send({ email: "reset@example.com", password: "NewSecurePass123!" })
      .expect(200);
  }, 15000);

  it("does not reveal whether an email address has an account", async () => {
    const app = createApp();
    const response = await request(app)
      .post("/api/auth/request-reset")
      .send({ email: "unknown@example.com" })
      .expect(200);

    expect(response.body).toEqual({
      success: true,
      message:
        "If an account exists for that email, password reset instructions will be sent.",
    });
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it("rejects expired password reset links", async () => {
    const store = createMemoryStore();
    const app = createApp(store);
    await register(app, "expired-reset@example.com").expect(201);
    await request(app)
      .post("/api/auth/request-reset")
      .send({ email: "expired-reset@example.com" })
      .expect(200);
    const emailCall = vi.mocked(sendPasswordResetEmail).mock.calls[0];
    expect(emailCall).toBeDefined();
    const token = new URL(emailCall![1]).searchParams.get("token");
    expect(token).toBeTruthy();
    store.passwordResetTokens[0]!.expiresAt = Date.now() - 1;

    await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: "NewSecurePass123!" })
      .expect(400, {
        error: "This password reset link is invalid or has expired.",
      });
  });

  it("anonymizes a deleted account while preserving its order history", async () => {
    const store = createMemoryStore();
    const app = createApp(store);
    await register(app, "delete-account@example.com").expect(201);
    const { token } = await login(app, "delete-account@example.com");
    const auth = { Authorization: `Bearer ${token}` };

    await request(app)
      .post("/api/cart")
      .set(auth)
      .send({
        productId: "prod-1",
        name: "Test product",
        price: 1000,
        quantity: 1,
      })
      .expect(201);
    await request(app)
      .post("/api/wishlist")
      .set(auth)
      .send({ productId: "prod-1" })
      .expect(200);
    await request(app)
      .post("/api/checkout")
      .set(auth)
      .send({ address: ADDRESS })
      .expect(201);
    expect(store.orders).toHaveLength(1);

    await request(app)
      .delete("/api/profile")
      .set(auth)
      .send({ password: PW })
      .expect(200);
    expect(store.wishlistItems).toEqual([]);
    expect(store.orders).toHaveLength(1);
    const deletedUser = store.users.find(
      (entry) => entry.name === "Deleted account",
    );
    expect(store.orders[0]?.userId).toBe(deletedUser?.id);
    expect(deletedUser).toMatchObject({
      name: "Deleted account",
      blocked: true,
      avatarUrl: null,
    });
    expect(deletedUser?.email).toMatch(/^deleted-.+@account\.invalid$/);
    await request(app).get("/api/profile").set(auth).expect(403);
    await request(app)
      .post("/api/auth/login")
      .send({ email: "delete-account@example.com", password: PW })
      .expect(401);
  });

  it("adds items to cart and creates an order for a signed-in user", async () => {
    const app = createApp();
    await register(app, "cart@example.com").expect(201);
    const { token } = await login(app, "cart@example.com");

    const cartAdd = await request(app)
      .post("/api/cart")
      .set("Authorization", `Bearer ${token}`)
      .send({
        productId: "prod-1",
        name: "ShopNest X12 Smartphone",
        price: 128000,
        quantity: 2,
      })
      .expect(201);
    expect(cartAdd.body.cart.items[0].quantity).toBe(2);

    const checkout = await request(app)
      .post("/api/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ address: ADDRESS })
      .expect(201);
    expect(checkout.body.order.total).toBeGreaterThan(0);
  });

  it("resolves stale cart product ids using the product slug", async () => {
    const app = createApp();
    await register(app, "stale-cart@example.com").expect(201);
    const { token } = await login(app, "stale-cart@example.com");

    const cartAdd = await request(app)
      .post("/api/cart")
      .set("Authorization", `Bearer ${token}`)
      .send({
        productId: "stale-product-id",
        slug: "vivid-wireless-earbuds",
        name: "Vivid Wireless Earbuds",
        price: 35500,
        quantity: 1,
      })
      .expect(201);

    expect(cartAdd.body.cart.items[0]).toMatchObject({
      productId: "prod-2",
      name: "Vivid Wireless Earbuds",
      price: 29900,
      quantity: 1,
    });
  });

  it("marks checkout orders containing pre-order products", async () => {
    const store = createMemoryStore();
    store.products[0]!.isPreOrder = true;
    const app = createApp(store);
    await register(app, "pre-order-customer@example.com").expect(201);
    const { token } = await login(app, "pre-order-customer@example.com");

    await request(app)
      .post("/api/cart")
      .set("Authorization", `Bearer ${token}`)
      .send({
        productId: store.products[0]!.id,
        name: store.products[0]!.name,
        price: store.products[0]!.price,
        quantity: 1,
      })
      .expect(201);

    const checkout = await request(app)
      .post("/api/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ address: ADDRESS })
      .expect(201);
    expect(checkout.body.order.isPreOrder).toBe(true);
  });

  it("calculates mixed-order installments and requires prepayment for pre-orders", async () => {
    const store = createMemoryStore();
    store.products[0]!.isPreOrder = true;
    store.products[0]!.price = 10000;
    store.products[1]!.price = 20000;
    store.products[1]!.salePrice = undefined;
    const app = createApp(store);
    await register(app, "pre-order-plan@example.com").expect(201);
    const { token } = await login(app, "pre-order-plan@example.com");

    for (const product of store.products.slice(0, 2)) {
      await request(app)
        .post("/api/cart")
        .set("Authorization", `Bearer ${token}`)
        .send({
          productId: product.id,
          name: product.name,
          price: product.price,
          quantity: 1,
        })
        .expect(201);
    }

    const rejected = await request(app)
      .post("/api/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ address: ADDRESS, paymentMethod: "PAY_ON_DELIVERY" })
      .expect(409);
    expect(rejected.body.error).toContain("first installment");

    const checkout = await request(app)
      .post("/api/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send({ address: ADDRESS })
      .expect(201);
    expect(checkout.body.order).toMatchObject({
      isPreOrder: true,
      total: 35600,
      upfrontAmount: 30600,
      amountPaid: 0,
      deliveryBalance: 5000,
    });
  });

  it("lets a real admin list and create products", async () => {
    const app = createApp(await makeStoreWithAdmin());
    const { token } = await login(app, "root@example.com");

    const list = await request(app)
      .get("/api/admin/products")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(Array.isArray(list.body.products)).toBe(true);

    await request(app)
      .post("/api/admin/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Summary Required Product",
        description: "Full description",
        price: 12000,
        category: "electronics",
        stock: 25,
      })
      .expect(400);

    await request(app)
      .post("/api/admin/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Too Many Product Images",
        description: "An invalid image gallery",
        shortDescription: "A test product with too many images.",
        price: 12000,
        category: "electronics",
        stock: 25,
        images: [
          "/uploads/admin-product-one.png",
          "/uploads/admin-product-two.png",
          "/uploads/admin-product-three.png",
          "/uploads/admin-product-four.png",
          "/uploads/admin-product-five.png",
        ],
      })
      .expect(400);

    await request(app)
      .post("/api/admin/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Admin New Product",
        description: "Created by admin",
        shortDescription: "A new admin product.",
        price: 12000,
        category: "electronics",
        stock: 25,
        isPreOrder: true,
      })
      .expect(400);

    await request(app)
      .post("/api/admin/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Invalid Pre-Order Product",
        description: "Invalid availability date",
        shortDescription: "An invalid pre-order test product.",
        price: 12000,
        category: "electronics",
        stock: 25,
        isPreOrder: true,
        preOrderAvailableAt: "2026-02-31",
      })
      .expect(400);

    await request(app)
      .post("/api/admin/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Duplicate Size Product",
        description: "Duplicate size options",
        shortDescription: "A product with duplicate sizes.",
        price: 12000,
        category: "electronics",
        stock: 25,
        sizes: ["M", "m"],
      })
      .expect(400);

    await request(app)
      .post("/api/admin/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Duplicate Color Product",
        description: "Duplicate color options",
        shortDescription: "A product with duplicate colors.",
        price: 12000,
        category: "electronics",
        stock: 25,
        colors: ["Navy", "navy"],
      })
      .expect(400);

    await request(app)
      .post("/api/admin/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Invalid Homepage Deal",
        description: "A deal without a discount",
        shortDescription: "A product that cannot be featured as a deal.",
        price: 12000,
        category: "electronics",
        stock: 25,
        showInDealsWorthGrabbing: true,
      })
      .expect(400);

    const created = await request(app)
      .post("/api/admin/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Admin New Product",
        description: "Created by admin",
        shortDescription: "Lightweight, everyday product.",
        price: 12000,
        salePrice: 10000,
        category: "electronics",
        stock: 25,
        sizes: ["S", "M", "38", "39"],
        colors: ["Black", "Navy blue"],
        showInPickedForToday: true,
        showInDealsWorthGrabbing: true,
        images: [
          "/uploads/admin-product-one.png",
          "/uploads/admin-product-two.png",
        ],
        isPreOrder: true,
        preOrderAvailableAt: "2026-12-15",
      })
      .expect(201);
    expect(created.body.product).toMatchObject({
      name: "Admin New Product",
      shortDescription: "Lightweight, everyday product.",
      isPreOrder: true,
      preOrderAvailableAt: "2026-12-15",
      showInPickedForToday: true,
      showInDealsWorthGrabbing: true,
      sizes: ["S", "M", "38", "39"],
      colors: ["Black", "Navy blue"],
      images: [
        "/uploads/admin-product-one.png",
        "/uploads/admin-product-two.png",
      ],
    });
    const publicProduct = await request(app)
      .get(`/api/products/${created.body.product.slug}`)
      .expect(200);
    expect(publicProduct.body.product).toMatchObject({
      showInPickedForToday: true,
      showInDealsWorthGrabbing: true,
    });

    const preOrderProducts = await request(app)
      .get("/api/products?preOrder=true")
      .expect(200);
    expect(preOrderProducts.body.products).toContainEqual(
      expect.objectContaining({
        name: "Admin New Product",
        isPreOrder: true,
        preOrderAvailableAt: "2026-12-15",
        shortDescription: "Lightweight, everyday product.",
        sizes: ["S", "M", "38", "39"],
        colors: ["Black", "Navy blue"],
      }),
    );
    expect(
      preOrderProducts.body.products.every(
        (product: { isPreOrder: boolean }) => product.isPreOrder,
      ),
    ).toBe(true);

    await request(app)
      .patch(`/api/admin/products/${created.body.product.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ price: 13000 })
      .expect(200);

    const placementUpdated = await request(app)
      .patch(`/api/admin/products/${created.body.product.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        showInPickedForToday: false,
        showInDealsWorthGrabbing: false,
      })
      .expect(200);
    expect(placementUpdated.body.product).toMatchObject({
      showInPickedForToday: false,
      showInDealsWorthGrabbing: false,
    });

    const updated = await request(app)
      .patch("/api/admin/products/prod-1")
      .set("Authorization", `Bearer ${token}`)
      .send({
        price: 12345,
        stock: 0,
        isPreOrder: true,
        preOrderAvailableAt: "2027-01-20",
        shortDescription: "Updated short summary.",
        sizes: ["37", "38"],
        colors: ["White", "Black"],
        image: "/uploads/admin-product.png",
      })
      .expect(200);
    expect(updated.body.product.price).toBe(12345);
    expect(updated.body.product.stock).toBe(0);
    expect(updated.body.product.isPreOrder).toBe(true);
    expect(updated.body.product.preOrderAvailableAt).toBe("2027-01-20");
    expect(updated.body.product.shortDescription).toBe("Updated short summary.");
    expect(updated.body.product.sizes).toEqual(["37", "38"]);
    expect(updated.body.product.colors).toEqual(["White", "Black"]);
    expect(updated.body.product.image).toBe("/uploads/admin-product.png");
    const galleryUpdated = await request(app)
      .patch("/api/admin/products/prod-1")
      .set("Authorization", `Bearer ${token}`)
      .send({
        images: [
          "/uploads/admin-product-view-one.png",
          "/uploads/admin-product-view-two.png",
        ],
      })
      .expect(200);
    expect(galleryUpdated.body.product).toMatchObject({
      image: "/uploads/admin-product-view-one.png",
      images: [
        "/uploads/admin-product-view-one.png",
        "/uploads/admin-product-view-two.png",
      ],
    });
  });

  it("allows only super admins to create categories that appear in the public category list", async () => {
    const app = createApp(await makeStoreWithAdmin());
    const { token: adminToken } = await login(app, "root@example.com");
    await register(app, "category-customer@example.com").expect(201);
    const { token: customerToken } = await login(
      app,
      "category-customer@example.com",
    );

    await request(app)
      .post("/api/admin/categories")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ name: "Seasonal Gifts", description: "Gift ideas" })
      .expect(403);

    const created = await request(app)
      .post("/api/admin/categories")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Seasonal Gifts",
        description: "Gift ideas",
        imageUrl: "/uploads/category-display.webp",
      })
      .expect(201);
    expect(created.body.category).toMatchObject({
      name: "Seasonal Gifts",
      slug: "seasonal-gifts",
      description: "Gift ideas",
      imageUrl: "/uploads/category-display.webp",
      active: true,
    });

    const publicCategories = await request(app)
      .get("/api/categories")
      .expect(200);
    expect(publicCategories.body.categories).toContainEqual(
      expect.objectContaining({
        name: "Seasonal Gifts",
        slug: "seasonal-gifts",
        imageUrl: "/uploads/category-display.webp",
      }),
    );

    const categoryId = String(created.body.category.id);
    await request(app)
      .patch(`/api/admin/categories/${categoryId}`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ name: "Holiday Gift Sets" })
      .expect(403);

    const edited = await request(app)
      .patch(`/api/admin/categories/${categoryId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "Holiday Gift Sets", description: "Updated gift ideas" })
      .expect(200);
    expect(edited.body.category).toMatchObject({
      id: categoryId,
      name: "Holiday Gift Sets",
      slug: "holiday-gift-sets",
      description: "Updated gift ideas",
      imageUrl: "/uploads/category-display.webp",
    });

    await request(app)
      .patch(`/api/admin/categories/${categoryId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "Phones and Tablets" })
      .expect(409);

    const updatedPublicCategories = await request(app)
      .get("/api/categories")
      .expect(200);
    expect(updatedPublicCategories.body.categories).toContainEqual(
      expect.objectContaining({
        name: "Holiday Gift Sets",
        slug: "holiday-gift-sets",
        imageUrl: "/uploads/category-display.webp",
      }),
    );
    expect(updatedPublicCategories.body.categories).not.toContainEqual(
      expect.objectContaining({ slug: "seasonal-gifts" }),
    );
  });

  it("disallows super admins from creating store owners while preserving seller access", async () => {
    const store = await makeStoreWithAdmin();
    const owners = [
      {
        id: "owner-one",
        name: "Owner One",
        email: "owner-one@example.com",
        storeName: "First Seller Store",
        slug: "first-seller-store",
      },
      {
        id: "owner-two",
        name: "Owner Two",
        email: "owner-two@example.com",
        storeName: "Second Seller Store",
        slug: "second-seller-store",
      },
    ];
    for (const owner of owners) {
      store.users.push({
        id: owner.id,
        name: owner.name,
        email: owner.email,
        passwordHash: await bcrypt.hash(PW, 4),
        role: "store_admin",
      });
      store.stores.push({
        id: `store-${owner.id}`,
        ownerId: owner.id,
        name: owner.storeName,
        slug: owner.slug,
        logoUrl: null,
        description: "",
        contactEmail: "",
        contactPhone: "",
      });
    }
    const app = createApp(store);
    const { token: adminToken } = await login(app, "root@example.com");

    await request(app)
      .post("/api/admin/store-admins")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "New Owner",
        email: "new-owner@example.com",
        storeName: "New Store",
        password: PW,
      })
      .expect(404);
    expect(store.users.some((entry) => entry.email === "new-owner@example.com")).toBe(false);
    expect(store.stores).toHaveLength(2);

    const first = await login(app, "owner-one@example.com");
    const second = await login(app, "owner-two@example.com");

    await request(app)
      .get("/api/seller/dashboard")
      .set("Authorization", `Bearer ${first.token}`)
      .expect(200)
      .then((response) =>
        expect(response.body.store.name).toBe("First Seller Store"),
      );
    await request(app)
      .get("/api/admin/users")
      .set("Authorization", `Bearer ${first.token}`)
      .expect(403);
    await request(app)
      .delete("/api/profile")
      .set("Authorization", `Bearer ${first.token}`)
      .send({ password: PW })
      .expect(403);
    await request(app)
      .put("/api/seller/store")
      .set("Authorization", `Bearer ${first.token}`)
      .send({
        name: "First Seller Storefront",
        description: "Independent seller",
        logoUrl: null,
        contactEmail: "first@store.example",
        contactPhone: "+234 800 100 0001",
      })
      .expect(200);
    await request(app)
      .put("/api/seller/store")
      .set("Authorization", `Bearer ${second.token}`)
      .send({
        name: "Second Seller Store",
        description: "Second independent seller",
        logoUrl: null,
        contactEmail: "invalid-email",
        contactPhone: "08020000002",
      })
      .expect(400);
    await request(app)
      .get("/api/contact?storeSlug=first-seller-storefront")
      .expect(200)
      .expect({
        email: "first@store.example",
        phone: "+234 800 100 0001",
        ...EMPTY_SOCIAL_LINKS,
      });
    await request(app)
      .get("/api/contact?storeSlug=second-seller-store")
      .expect(200)
      .expect({ email: "", phone: "", ...EMPTY_SOCIAL_LINKS });
    await request(app)
      .put("/api/seller/store")
      .set("Authorization", `Bearer ${second.token}`)
      .send({
        name: "Second Seller Store",
        description: "Second independent seller",
        logoUrl: null,
        contactEmail: "second@store.example",
        contactPhone: "+234 800 200 0002",
      })
      .expect(200);
    await request(app)
      .get("/api/contact?storeSlug=second-seller-store")
      .expect(200)
      .expect({
        email: "second@store.example",
        phone: "+234 800 200 0002",
        ...EMPTY_SOCIAL_LINKS,
      });

    const categoryImage = "/uploads/store-category.png";
    const createdCategory = await request(app)
      .post("/api/seller/categories")
      .set("Authorization", `Bearer ${first.token}`)
      .send({
        name: "Handmade Goods",
        description: "Locally made",
        imageUrl: categoryImage,
      })
      .expect(201);
    expect(createdCategory.body.category.imageUrl).toBe(categoryImage);
    const categoryId = createdCategory.body.category.id as string;
    const updatedCategoryImage = "/uploads/updated-store-category.png";
    await request(app)
      .patch(`/api/seller/categories/${categoryId}`)
      .set("Authorization", `Bearer ${second.token}`)
      .send({
        name: "Handmade Goods",
        description: "Locally made",
        imageUrl: categoryImage,
      })
      .expect(404);
    await request(app)
      .patch(`/api/seller/categories/${categoryId}`)
      .set("Authorization", `Bearer ${first.token}`)
      .send({
        name: "Handmade Goods",
        description: "Locally crafted",
        imageUrl: updatedCategoryImage,
      })
      .expect(200)
      .then((response) =>
        expect(response.body.category).toMatchObject({
          description: "Locally crafted",
          imageUrl: updatedCategoryImage,
        }),
      );
    const unusedCategory = await request(app)
      .post("/api/seller/categories")
      .set("Authorization", `Bearer ${first.token}`)
      .send({ name: "Accessories" })
      .expect(201);
    await request(app)
      .delete(`/api/seller/categories/${unusedCategory.body.category.id}`)
      .set("Authorization", `Bearer ${first.token}`)
      .expect(200);
    const productImages = [
      "/uploads/store-product-one.png",
      "/uploads/store-product-two.png",
      "/uploads/store-product-three.png",
      "/uploads/store-product-four.png",
    ];
    await request(app)
      .post("/api/seller/products")
      .set("Authorization", `Bearer ${first.token}`)
      .send({
        name: "Handmade Basket",
        description: "A woven basket.",
        category: "handmade-goods",
        price: 12000,
        stock: 4,
        sizes: ["XS", "S", "M", "L", "XL", "XXL"],
        images: productImages,
      })
      .expect(400);
    const product = await request(app)
      .post("/api/seller/products")
      .set("Authorization", `Bearer ${first.token}`)
      .send({
        name: "Handmade Basket",
        description: "A woven basket.",
        shortDescription: "A handcrafted woven storage basket.",
        category: "handmade-goods",
        price: 12000,
        stock: 4,
        sizes: ["XS", "S", "M", "L", "XL", "XXL"],
        images: productImages,
      })
      .expect(201);
    expect(product.body.product.images).toEqual(productImages);
    expect(product.body.product.shortDescription).toBe(
      "A handcrafted woven storage basket.",
    );
    expect(product.body.product.sizes).toEqual([
      "XS",
      "S",
      "M",
      "L",
      "XL",
      "XXL",
    ]);
    const replacementImages = [
      "/uploads/store-product-edited-one.png",
      "/uploads/store-product-edited-two.png",
    ];
    await request(app)
      .get(`/api/products/${product.body.product.slug}`)
      .expect(200)
      .then((response) =>
        expect(response.body.product).toMatchObject({
          shortDescription: "A handcrafted woven storage basket.",
          description: "A woven basket.",
        }),
      );
    await request(app)
      .patch(`/api/seller/products/${product.body.product.id}`)
      .set("Authorization", "Bearer " + first.token)
      .send({
        description: "Updated basket description.",
        images: replacementImages,
        sizes: ["S", "M", "L"],
      })
      .expect(200)
      .then((response) =>
        expect(response.body.product).toMatchObject({
          description: "Updated basket description.",
          shortDescription: "A handcrafted woven storage basket.",
          image: replacementImages[0],
          images: replacementImages,
          sizes: ["S", "M", "L"],
        }),
      );
    await request(app)
      .delete(`/api/seller/categories/${categoryId}`)
      .set("Authorization", `Bearer ${first.token}`)
      .expect(409);

    await request(app)
      .get("/api/seller/products")
      .set("Authorization", `Bearer ${second.token}`)
      .expect(200)
      .then((response) => expect(response.body.products).toHaveLength(0));
    await request(app)
      .patch(`/api/seller/products/${product.body.product.id}`)
      .set("Authorization", `Bearer ${second.token}`)
      .send({ stock: 99 })
      .expect(404);
    await request(app)
      .get("/api/stores/first-seller-storefront")
      .expect(200)
      .then((response) => {
        expect(response.body.products[0].name).toBe("Handmade Basket");
        expect(response.body.products[0].description).toBe(
          "Updated basket description.",
        );
        expect(response.body.products[0].images).toEqual(replacementImages);
        expect(response.body.products[0].sizes).toEqual(["S", "M", "L"]);
        expect(response.body.categories).toEqual([
          expect.objectContaining({
            slug: "handmade-goods",
            imageUrl: updatedCategoryImage,
          }),
        ]);
      });

    await register(app, "store-order-buyer@example.com");
    const { token: buyerToken } = await login(
      app,
      "store-order-buyer@example.com",
    );
    await request(app)
      .post("/api/cart")
      .set("Authorization", `Bearer ${buyerToken}`)
      .send({
        productId: product.body.product.id,
        name: "Handmade Basket",
        price: 12000,
        quantity: 1,
      })
      .expect(201);
    await request(app)
      .post("/api/checkout")
      .set("Authorization", `Bearer ${buyerToken}`)
      .send({ address: ADDRESS })
      .expect(201);

    const sellerOrders = await request(app)
      .get("/api/seller/orders")
      .set("Authorization", `Bearer ${first.token}`)
      .expect(200);
    expect(sellerOrders.body.orders).toHaveLength(1);
    const sellerOrder = sellerOrders.body.orders[0];
    await request(app)
      .patch(`/api/seller/orders/${sellerOrder.id}`)
      .set("Authorization", `Bearer ${first.token}`)
      .send({ status: "SHIPPED", trackingNo: "SHOP-TRACK-1" })
      .expect(200);
    expect(store.storeOrders[0]).toMatchObject({
      status: "shipped",
      trackingNo: "SHOP-TRACK-1",
    });
  }, 15000);

  it("restricts admin order and user views and supports order tracking", async () => {
    const store = await makeStoreWithAdmin();
    const app = createApp(store);
    const { token: adminToken } = await login(app, "root@example.com");

    await request(app).get("/api/admin/orders").expect(403);
    await request(app).get("/api/admin/users").expect(403);

    await register(app, "buyer@example.com").expect(201);
    const { token: preBlockToken } = await login(app, "buyer@example.com");
    const buyer = store.users.find(
      (entry) => entry.email === "buyer@example.com",
    );
    expect(buyer).toBeDefined();
    await request(app)
      .patch(`/api/admin/users/${buyer?.id}/block`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ blocked: true })
      .expect(200);
    expect(
      (
        await request(app)
          .post("/api/auth/login")
          .send({ email: "buyer@example.com", password: PW })
      ).status,
    ).toBe(403);
    await request(app)
      .post("/api/cart")
      .set("Authorization", `Bearer ${preBlockToken}`)
      .send({
        productId: "prod-1",
        name: "iPhone 18 Pro Max",
        price: 1530000,
        quantity: 1,
      })
      .expect(403);
    await request(app)
      .post("/api/checkout")
      .set("Authorization", `Bearer ${preBlockToken}`)
      .send({ address: ADDRESS })
      .expect(403);
    await request(app)
      .post("/api/payments/initialize")
      .set("Authorization", `Bearer ${preBlockToken}`)
      .send({ orderId: "blocked-user-order" })
      .expect(403);
    await request(app)
      .patch(`/api/admin/users/${buyer?.id}/block`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ blocked: false })
      .expect(200);
    const { token: buyerToken } = await login(app, "buyer@example.com");
    await request(app)
      .post("/api/cart")
      .set("Authorization", `Bearer ${buyerToken}`)
      .send({
        productId: "prod-1",
        name: "ShopNest X12 Smartphone",
        price: 128000,
        quantity: 1,
      })
      .expect(201);
    const checkout = await request(app)
      .post("/api/checkout")
      .set("Authorization", `Bearer ${buyerToken}`)
      .send({ address: ADDRESS })
      .expect(201);

    const orderId = checkout.body.order.id as string;
    const markedPreOrder = await request(app)
      .patch(`/api/admin/orders/${orderId}/pre-order`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isPreOrder: true })
      .expect(200);
    expect(markedPreOrder.body.order).toMatchObject({
      id: orderId,
      isPreOrder: true,
    });
    const orders = await request(app)
      .get("/api/admin/orders")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);
    expect(orders.body.orders).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: orderId,
          customerEmail: "buyer@example.com",
          status: "pending",
          isPreOrder: true,
          items: [
            expect.objectContaining({
              name: "iPhone 18 Pro Max",
              quantity: 1,
              image: "/featured-products/iphone-18-pro-max.jpg",
            }),
          ],
        }),
      ]),
    );

    const users = await request(app)
      .get("/api/admin/users")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);
    expect(users.body.users).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          email: "buyer@example.com",
          role: "customer",
          blocked: false,
        }),
      ]),
    );
    await request(app)
      .delete(`/api/admin/users/${buyer?.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(409);

    await request(app)
      .patch(`/api/admin/orders/${orderId}/tracking`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ trackingNo: "MH-TRACK-123", status: "shipped" })
      .expect(200);
    expect(store.orders.find((order) => order.id === orderId)?.status).toBe(
      "shipped",
    );
    expect(store.shipments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          orderId,
          trackingNo: "MH-TRACK-123",
          status: "shipped",
        }),
      ]),
    );

    await request(app)
      .patch(`/api/admin/orders/${orderId}/tracking`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ trackingNo: "MH-TRACK-123", status: "delivered" })
      .expect(200);
    expect(store.orders.find((order) => order.id === orderId)?.status).toBe(
      "delivered",
    );

    await register(app, "disposable@example.com").expect(201);
    const disposable = store.users.find(
      (entry) => entry.email === "disposable@example.com",
    );
    await request(app)
      .delete(`/api/admin/users/${disposable?.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);
    expect(
      store.users.some((entry) => entry.email === "disposable@example.com"),
    ).toBe(false);
  }, 15000);

  it("accepts validated product image uploads from admins only", async () => {
    const app = createApp(await makeStoreWithAdmin());
    await request(app)
      .post("/api/admin/uploads")
      .send({ image: "data:image/png;base64,not-an-image" })
      .expect(403);

    const { token } = await login(app, "root@example.com");
    await request(app)
      .post("/api/admin/uploads")
      .set("Authorization", `Bearer ${token}`)
      .send({
        image: "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=",
      })
      .expect(400);

    const uploaded = await request(app)
      .post("/api/admin/uploads")
      .set("Authorization", `Bearer ${token}`)
      .send({
        image:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Q9sAAAAASUVORK5CYII=",
      })
      .expect(201);
    const filename = uploaded.body.image.split("/").pop() as string;
    try {
      expect(uploaded.body.image).toMatch(/^\/uploads\/[a-f0-9-]+\.png$/);
      await request(app).get(uploaded.body.image).expect(200);
    } finally {
      await rm(path.join(uploadsDirectory, filename), { force: true });
    }
  });

  it("publishes and removes uploaded advert images and videos", async () => {
    const app = createApp(await makeStoreWithAdmin());
    const { token } = await login(app, "root@example.com");
    const image = await request(app)
      .post("/api/admin/adverts")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title: "Summer sale",
        media:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Q9sAAAAASUVORK5CYII=",
      })
      .expect(201);
    const video = await request(app)
      .post("/api/admin/adverts")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title: "Product video",
        description: "See the latest products in action.",
        media: `data:video/webm;base64,${Buffer.from([0x1a, 0x45, 0xdf, 0xa3]).toString("base64")}`,
      })
      .expect(201);
    expect(video.body.advert.description).toBe(
      "See the latest products in action.",
    );
    const videos = [video.body.advert];
    for (let index = 1; index < 4; index += 1) {
      const additionalVideo = await request(app)
        .post("/api/admin/adverts")
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: `Product video ${index + 1}`,
          description: "A video promotion.",
          media: `data:video/webm;base64,${Buffer.from([0x1a, 0x45, 0xdf, 0xa3]).toString("base64")}`,
        })
        .expect(201);
      videos.push(additionalVideo.body.advert);
    }
    await request(app)
      .post("/api/admin/adverts")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title: "Fifth video",
        description: "A video promotion.",
        media: `data:video/webm;base64,${Buffer.from([0x1a, 0x45, 0xdf, 0xa3]).toString("base64")}`,
      })
      .expect(409)
      .expect(({ body }) =>
        expect(body.error).toBe("You can have no more than 4 video adverts."),
      );
    await request(app)
      .post("/api/admin/adverts")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title: "Missing description",
        media: `data:video/webm;base64,${Buffer.from([0x1a, 0x45, 0xdf, 0xa3]).toString("base64")}`,
      })
      .expect(400)
      .expect(({ body }) =>
        expect(body.error).toBe("Video description is required."),
      );

    expect(image.body.advert.mediaType).toBe("image");
    expect(video.body.advert.mediaType).toBe("video");
    const listing = await request(app).get("/api/adverts").expect(200);
    expect(listing.body.adverts).toHaveLength(5);
    expect(
      listing.body.adverts.filter(
        (advert: { mediaType: string }) => advert.mediaType === "video",
      ),
    ).toHaveLength(4);
    expect(listing.body.adverts.map((advert: { id: string }) => advert.id)).toContain(
      image.body.advert.id,
    );

    await request(app)
      .delete(`/api/admin/adverts/${image.body.advert.id}`)
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    for (const videoAdvert of videos) {
      await request(app)
        .delete(`/api/admin/adverts/${videoAdvert.id}`)
        .set("Authorization", `Bearer ${token}`)
        .expect(200);
    }
    await request(app)
      .get("/api/adverts")
      .expect(200)
      .then((response) => expect(response.body.adverts).toHaveLength(0));
  });
});

describe("authentication hardening", () => {
  it("ignores role=admin sent at registration", async () => {
    const app = createApp();
    const reg = await register(app, "sneaky@example.com", {
      role: "admin",
    }).expect(201);
    expect(reg.body.user.role).toBe("customer");
    const { token } = await login(app, "sneaky@example.com");
    await request(app)
      .get("/api/admin/products")
      .set("Authorization", `Bearer ${token}`)
      .expect(403);
  });

  it("ignores a forged x-user-id header", async () => {
    const app = createApp(await makeStoreWithAdmin());
    await request(app)
      .get("/api/admin/overview")
      .set("x-user-id", "admin-test")
      .expect(403);
    await request(app)
      .get("/api/orders")
      .set("x-user-id", "admin-test")
      .expect(401);
  });

  it("ignores an unsigned bearer value and a token signed with another secret", async () => {
    const app = createApp(await makeStoreWithAdmin());
    await request(app)
      .get("/api/admin/overview")
      .set("Authorization", "Bearer admin-test")
      .expect(403);
    const jwt = (await import("jsonwebtoken")).default;
    const forged = jwt.sign({}, "some-other-secret", { subject: "admin-test" });
    await request(app)
      .get("/api/admin/overview")
      .set("Authorization", `Bearer ${forged}`)
      .expect(403);
  });
});

describe("delivery address", () => {
  const withCart = async () => {
    const store = createMemoryStore();
    const app = createApp(store);
    await register(app, "addr@example.com").expect(201);
    const { token } = await login(app, "addr@example.com");
    await request(app)
      .post("/api/cart")
      .set("Authorization", `Bearer ${token}`)
      .send({ productId: "prod-1", name: "X12", price: 1000, quantity: 1 })
      .expect(201);
    return { app, token, store };
  };
  const checkout = (
    app: ReturnType<typeof createApp>,
    token: string,
    body: object,
  ) =>
    request(app)
      .post("/api/checkout")
      .set("Authorization", `Bearer ${token}`)
      .send(body);

  it("refuses checkout with no address", async () => {
    const { app, token } = await withCart();
    const res = await checkout(app, token, {}).expect(400);
    expect(Object.keys(res.body.errors)).toEqual(
      expect.arrayContaining([
        "recipientName",
        "phone",
        "state",
        "city",
        "streetAddress",
      ]),
    );
  });

  it("rejects a bad phone number and unknown state", async () => {
    const { app, token } = await withCart();
    const res = await checkout(app, token, {
      address: {
        ...ADDRESS,
        phone: "12345",
        state: "Atlantis",
      },
    }).expect(400);
    expect(Object.keys(res.body.errors).sort()).toEqual([
      "phone",
      "state",
    ]);
  });

  it("accepts +234 numbers, normalises the address and stores it on the order", async () => {
    const { app, token } = await withCart();
    const res = await checkout(app, token, {
      address: {
        ...ADDRESS,
        phone: "+234 803 123 4567",
        recipientName: "  Ada   Obi ",
        nearestBusStop: "  Allen   Roundabout ",
        role: "admin",
      },
    }).expect(201);
    expect(res.body.order.shippingAddress).toEqual({
      ...ADDRESS,
      phone: "+2348031234567",
      nearestBusStop: "Allen Roundabout",
      country: "Nigeria",
    });
    const orders = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(orders.body.orders[0].shippingAddress.city).toBe("Ikeja");
    expect(orders.body.orders[0].createdAt).toEqual(expect.any(String));
    expect(orders.body.orders[0].items[0].image).toBe(
      "/featured-products/iphone-18-pro-max.jpg",
    );
  });

  it("stores pay-on-delivery orders without starting online payment", async () => {
    const { app, token } = await withCart();
    const placed = await checkout(app, token, {
      address: ADDRESS,
      paymentMethod: "PAY_ON_DELIVERY",
    }).expect(201);
    expect(placed.body.order.paymentMethod).toBe("PAY_ON_DELIVERY");
    expect(placed.body.order.paymentStatus).toBe("pending");

    const orders = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(orders.body.orders[0].paymentMethod).toBe("PAY_ON_DELIVERY");

    await request(app)
      .post("/api/payments/initialize")
      .set("Authorization", `Bearer ${token}`)
      .send({ orderId: placed.body.order.id })
      .expect(409);
  });

  it("allows customers to cancel their own unpaid orders", async () => {
    const { app, token } = await withCart();
    const placed = await checkout(app, token, {
      address: ADDRESS,
      paymentMethod: "PAY_ON_DELIVERY",
    }).expect(201);
    await register(app, "not-owner@example.com").expect(201);
    const { token: otherToken } = await login(app, "not-owner@example.com");

    await request(app)
      .post(`/api/orders/${placed.body.order.id}/cancel`)
      .set("Authorization", "Bearer " + otherToken)
      .expect(404);

    await request(app)
      .post(`/api/orders/${placed.body.order.id}/cancel`)
      .set("Authorization", "Bearer " + token)
      .expect(200, { success: true, status: "cancelled" });

    const orders = await request(app)
      .get("/api/orders")
      .set("Authorization", "Bearer " + token)
      .expect(200);
    expect(orders.body.orders[0].status).toBe("cancelled");

    await request(app)
      .post(`/api/orders/${placed.body.order.id}/cancel`)
      .set("Authorization", "Bearer " + token)
      .expect(409);
  });

  it("prevents customers from cancelling orders after 24 hours", async () => {
    const { app, token, store } = await withCart();
    const placed = await checkout(app, token, {
      address: ADDRESS,
      paymentMethod: "PAY_ON_DELIVERY",
    }).expect(201);
    const order = store.orders.find(
      (entry) => entry.id === placed.body.order.id,
    );
    expect(order).toBeDefined();
    if (!order) throw new Error("Expected the placed order in the memory store.");
    order.createdAt = new Date(
      Date.now() - 24 * 60 * 60 * 1000 - 1,
    ).toISOString();

    await request(app)
      .post(`/api/orders/${order.id}/cancel`)
      .set("Authorization", `Bearer ${token}`)
      .expect(409, {
        error: "The 24-hour cancellation window has expired.",
      });
    expect(order.status).toBe("pending");
  });

  it("refuses cancellation after an order has shipped", async () => {
    const store = await makeStoreWithAdmin();
    const app = createApp(store);
    await register(app, "shipping@example.com").expect(201);
    const { token: customerToken } = await login(app, "shipping@example.com");
    const { token: adminToken } = await login(app, "root@example.com");
    await request(app)
      .post("/api/cart")
      .set("Authorization", "Bearer " + customerToken)
      .send({ productId: "prod-1", name: "X12", price: 1000, quantity: 1 })
      .expect(201);
    const placed = await checkout(app, customerToken, {
      address: ADDRESS,
      paymentMethod: "PAY_ON_DELIVERY",
    }).expect(201);

    await request(app)
      .patch(`/api/admin/orders/${placed.body.order.id}/tracking`)
      .set("Authorization", "Bearer " + adminToken)
      .send({ status: "shipped", trackingNo: "MH-TRACK-1" })
      .expect(200);

    await request(app)
      .post(`/api/orders/${placed.body.order.id}/cancel`)
      .set("Authorization", "Bearer " + customerToken)
      .expect(409, {
        error: "Orders cannot be cancelled after they have shipped.",
      });
  });

  it("rejects an unsupported checkout payment method", async () => {
    const { app, token } = await withCart();
    await checkout(app, token, {
      address: ADDRESS,
      paymentMethod: "CASH_WHENEVER",
    }).expect(400);
  });
});

describe("wishlist", () => {
  it("persists products per user and removes them", async () => {
    const app = createApp();
    await register(app, "wishlist-owner@example.com").expect(201);
    await register(app, "wishlist-other@example.com").expect(201);
    const { token: ownerToken } = await login(
      app,
      "wishlist-owner@example.com",
    );
    const { token: otherToken } = await login(
      app,
      "wishlist-other@example.com",
    );

    await request(app).get("/api/wishlist").expect(401);
    await request(app)
      .post("/api/wishlist")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ productId: "unknown-product" })
      .expect(404);

    await request(app)
      .post("/api/wishlist")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ productId: "prod-1" })
      .expect(200, { success: true, productId: "prod-1" });
    await request(app)
      .post("/api/wishlist")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ productId: "prod-1" })
      .expect(200, { success: true, productId: "prod-1" });

    const ownerWishlist = await request(app)
      .get("/api/wishlist")
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200);
    expect(ownerWishlist.body.products).toHaveLength(1);
    expect(ownerWishlist.body.products[0]).toMatchObject({
      id: "prod-1",
      slug: "markethub-x12-smartphone",
    });

    const otherWishlist = await request(app)
      .get("/api/wishlist")
      .set("Authorization", `Bearer ${otherToken}`)
      .expect(200);
    expect(otherWishlist.body.products).toEqual([]);

    await request(app)
      .delete("/api/wishlist/prod-1")
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200, { success: true, productId: "prod-1" });
    const emptyWishlist = await request(app)
      .get("/api/wishlist")
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200);
    expect(emptyWishlist.body.products).toEqual([]);
  });
});

describe("Paystack payments", () => {
  const setup = async () => {
    const app = createApp();
    const email = `pay-${crypto.randomUUID()}@example.com`;
    await register(app, email).expect(201);
    const { token, user } = await login(app, email);
    await request(app)
      .post("/api/cart")
      .set("Authorization", `Bearer ${token}`)
      .send({ productId: "prod-1", name: "X12", price: 1000, quantity: 1 })
      .expect(201);
    const order = (
      await request(app)
        .post("/api/checkout")
        .set("Authorization", `Bearer ${token}`)
        .send({ address: ADDRESS })
        .expect(201)
    ).body.order;
    return { app, token, user, order };
  };

  it("initializes a transaction in kobo for the order owner only", async () => {
    const { app, token, order } = await setup();
    const res = await request(app)
      .post("/api/payments/initialize")
      .set("Authorization", `Bearer ${token}`)
      .send({ orderId: order.id })
      .expect(200);
    expect(res.body.authorizationUrl).toContain("paystack");
    expect(res.body.reference.startsWith(order.orderNumber)).toBe(true);
    expect(vi.mocked(initializeTransaction).mock.calls[0]![0].amountKobo).toBe(
      Math.round(order.total * 100),
    );

    await register(app, "other@example.com").expect(201);
    const other = await login(app, "other@example.com");
    await request(app)
      .post("/api/payments/initialize")
      .set("Authorization", `Bearer ${other.token}`)
      .send({ orderId: order.id })
      .expect(404);
  });

  it("uses a hard-to-guess callback reference that can be verified without signing in", async () => {
    const { app, token, order } = await setup();
    const init = await request(app)
      .post("/api/payments/initialize")
      .set("Authorization", "Bearer " + token)
      .send({ orderId: order.id });
    expect(init.status, JSON.stringify(init.body)).toBe(200);
    const { body } = init;

    expect(body.reference.startsWith(`${order.orderNumber}_`)).toBe(true);
    expect(body.reference.split("_").pop()).toMatch(/^[a-f0-9]{32}$/);
    const calls = vi.mocked(initializeTransaction).mock.calls;
    expect(calls[calls.length - 1]?.[0].callbackUrl).toBe(
      "http://localhost:3000/orders/" + encodeURIComponent(body.reference),
    );

    vi.mocked(verifyTransaction).mockResolvedValueOnce({
      status: "success",
      amount: Math.round(order.total * 100),
      currency: "NGN",
      reference: body.reference,
    });
    const verified = await request(app)
      .get(`/api/payments/verify/${body.reference}`)
      .expect(200);
    expect(verified.body.paid).toBe(true);
  });

  it("marks the order paid only when Paystack confirms the exact amount", async () => {
    const { app, token, order } = await setup();
    const { body } = await request(app)
      .post("/api/payments/initialize")
      .set("Authorization", `Bearer ${token}`)
      .send({ orderId: order.id })
      .expect(200);

    vi.mocked(verifyTransaction).mockResolvedValueOnce({
      status: "success",
      amount: 100,
      currency: "NGN",
      reference: body.reference,
    });
    const wrong = await request(app)
      .get(`/api/payments/verify/${body.reference}`)
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(wrong.body.paid).toBe(false);

    vi.mocked(verifyTransaction).mockResolvedValueOnce({
      status: "success",
      amount: Math.round(order.total * 100),
      currency: "NGN",
      reference: body.reference,
    });
    const ok = await request(app)
      .get(`/api/payments/verify/${body.reference}`)
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(ok.body.paid).toBe(true);

    const orders = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(orders.body.orders[0].paymentStatus).toBe("success");
    await request(app)
      .post(`/api/orders/${order.id}/cancel`)
      .set("Authorization", "Bearer " + token)
      .expect(409, {
        error:
          "Only unpaid orders can be cancelled. Contact support about a refund.",
      });
  });

  describe("pre-order installment settlement", () => {
      it("charges the upfront amount, records a partial payment, then settles on delivery", async () => {
        const store = await makeStoreWithAdmin();
        store.products[0]!.isPreOrder = true;
        store.products[0]!.price = 10000;
        const app = createApp(store);
        await register(app, "installment-customer@example.com").expect(201);
        const { token } = await login(app, "installment-customer@example.com");
        const { token: adminToken } = await login(app, "root@example.com");
        await request(app)
          .post("/api/cart")
          .set("Authorization", `Bearer ${token}`)
          .send({
            productId: store.products[0]!.id,
            name: store.products[0]!.name,
            price: store.products[0]!.price,
            quantity: 1,
          })
          .expect(201);
        const order = (
          await request(app)
            .post("/api/checkout")
            .set("Authorization", `Bearer ${token}`)
            .send({ address: ADDRESS })
            .expect(201)
        ).body.order;

        expect(order).toMatchObject({
          total: 14200,
          upfrontAmount: 9200,
          deliveryBalance: 5000,
        });
        const initialized = await request(app)
          .post("/api/payments/initialize")
          .set("Authorization", `Bearer ${token}`)
          .send({ orderId: order.id })
          .expect(200);
        expect(vi.mocked(initializeTransaction).mock.calls[0]![0].amountKobo).toBe(
          920000,
        );

        vi.mocked(verifyTransaction).mockResolvedValueOnce({
          status: "success",
          amount: 1420000,
          currency: "NGN",
          reference: initialized.body.reference,
        });
        const fullTotal = await request(app)
          .get(`/api/payments/verify/${initialized.body.reference}`)
          .expect(200);
        expect(fullTotal.body.paid).toBe(false);

        vi.mocked(verifyTransaction).mockResolvedValueOnce({
          status: "success",
          amount: 920000,
          currency: "NGN",
          reference: initialized.body.reference,
        });
        const verified = await request(app)
          .get(`/api/payments/verify/${initialized.body.reference}`)
          .expect(200);
        expect(verified.body).toMatchObject({
          paid: true,
          partial: true,
          balanceDue: 5000,
        });
        await request(app)
          .post("/api/payments/initialize")
          .set("Authorization", `Bearer ${token}`)
          .send({ orderId: order.id })
          .expect(409);

        await request(app)
          .patch(`/api/admin/orders/${order.id}/delivery-payment`)
          .set("Authorization", `Bearer ${token}`)
          .expect(403);
        await request(app)
          .patch(`/api/admin/orders/${order.id}/delivery-payment`)
          .set("Authorization", `Bearer ${adminToken}`)
          .expect(409);
        await request(app)
          .patch(`/api/admin/orders/${order.id}/status`)
          .set("Authorization", `Bearer ${adminToken}`)
          .send({ status: "DELIVERED" })
          .expect(200);
        await request(app)
          .patch(`/api/admin/orders/${order.id}/delivery-payment`)
          .set("Authorization", `Bearer ${adminToken}`)
          .expect(200);

        const orders = await request(app)
          .get("/api/orders")
          .set("Authorization", `Bearer ${token}`)
          .expect(200);
        expect(orders.body.orders[0]).toMatchObject({
          paymentStatus: "success",
          amountPaid: 14200,
          deliveryBalance: 0,
        });
      });
  });

  it("rejects webhooks with a bad signature and accepts a correctly signed charge.success", async () => {
    const { app, token, order } = await setup();
    const payload = JSON.stringify({
      event: "charge.success",
      data: {
        reference: `${order.orderNumber}_abc`,
        status: "success",
        currency: "NGN",
        amount: Math.round(order.total * 100),
      },
    });

    await request(app)
      .post("/api/webhooks/paystack")
      .set("Content-Type", "application/json")
      .set("x-paystack-signature", "deadbeef")
      .send(payload)
      .expect(401);

    const sig = crypto
      .createHmac("sha512", SECRET)
      .update(payload)
      .digest("hex");
    await request(app)
      .post("/api/webhooks/paystack")
      .set("Content-Type", "application/json")
      .set("x-paystack-signature", sig)
      .send(payload)
      .expect(200);

    const orders = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(orders.body.orders[0].paymentStatus).toBe("success");
  });
});

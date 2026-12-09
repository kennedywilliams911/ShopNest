import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import type { Application } from "express";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/error.js";
import { requireAdmin, requireAuth } from "./middleware/auth.js";
import { createMemoryStore } from "./lib/store.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerCatalogRoutes } from "./routes/catalog.js";
import { registerReviewRoutes } from "./routes/reviews.js";
import { registerCartRoutes } from "./routes/cart.js";
import { registerCheckoutRoutes } from "./routes/checkout.js";
import { registerAdminRoutes } from "./routes/admin.js";
import { registerPaymentRoutes } from "./routes/payments.js";
import { registerProfileRoutes } from "./routes/profile.js";
import { registerWishlistRoutes } from "./routes/wishlist.js";
import { registerSellerRoutes } from "./routes/seller.js";
import { registerAnalyticsRoutes } from "./routes/analytics.js";
import { sessionMiddleware } from "./lib/session.js";
import { uploadsDirectory } from "./lib/uploads.js";

export const createApp = (store = createMemoryStore()) => {
  const app: Application = express();

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (env.frontendOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`CORS blocked for origin: ${origin}`));
      },
      credentials: true,
    }),
  );
  const captureRawBody: NonNullable<
    Parameters<typeof express.json>[0]
  >["verify"] = (req, _res, buf) => {
    (req as typeof req & { rawBody?: Buffer }).rawBody = buf;
  };
  const defaultJsonParser = express.json({
    limit: "28mb",
    verify: captureRawBody,
  });
  const advertJsonParser = express.json({
    limit: "70mb",
    verify: captureRawBody,
  });
  app.use((req, res, next) => {
    const isAdvertUpload =
      req.method === "POST" && req.path === "/api/admin/adverts";
    (isAdvertUpload ? advertJsonParser : defaultJsonParser)(req, res, next);
  });
  app.use(cookieParser());
  app.use(
    rateLimit({
      windowMs: 60_000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "shopnest-api", environment: env.nodeEnv });
  });

  app.use(sessionMiddleware);
  app.use((req, _res, next) => {
    req.user = undefined;
    next();
  });
  app.use("/uploads", express.static(uploadsDirectory, { maxAge: "1y", immutable: true }));

  registerAuthRoutes(app, store);
  registerCatalogRoutes(app, store);
  registerReviewRoutes(app, store, requireAuth(store));
  registerCartRoutes(app, store);
  registerCheckoutRoutes(app, store);
  registerWishlistRoutes(app, store);
  registerPaymentRoutes(app, store);
  registerAnalyticsRoutes(app, store);
  registerAdminRoutes(app, store);

  app.use(requireAuth(store));
  registerSellerRoutes(app, store);
  registerProfileRoutes(app, store);
  app.get("/api/me", (req, res) => {
    res.json({ user: req.user });
  });

  app.use(requireAdmin(store));
  app.get("/api/admin/secure", (_req, res) => {
    res.json({ ok: true, message: "Admin access is active." });
  });

  app.use(errorHandler);

  return app;
};

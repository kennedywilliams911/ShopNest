import type { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { isDatabaseReady, type Store } from "../lib/store.js";
import { isPlatformAdmin, toPublicRole } from "../lib/roles.js";

export const requireAuth = (store: Store) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    const userId =
      (req.headers["x-user-id"] as string | undefined) ??
      req.headers.authorization?.replace("Bearer ", "") ??
      "";
    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }

    if (await isDatabaseReady()) {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (user) {
        if (user.blocked) {
          return res.status(403).json({ error: "This account has been blocked. Contact support for assistance." });
        }
        req.user = {
          id: user.id,
          name: user.name,
          email: user.email,
          role: toPublicRole(user.role),
          passwordHash: user.passwordHash,
        };
        return next();
      }
    }

    const user = store.users.find((entry) => entry.id === userId);
    if (!user) {
      return res.status(401).json({ error: "Invalid session user" });
    }
    if (user.blocked) {
      return res.status(403).json({ error: "This account has been blocked. Contact support for assistance." });
    }

    req.user = user;
    next();
  };
};

export const requireAdmin = (store: Store) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    const user =
      req.user ??
      store.users.find((entry) => entry.id === req.headers["x-user-id"]);
    if (user && isPlatformAdmin(user.role)) {
      return next();
    }

    if (await isDatabaseReady()) {
      const adminId = String(req.headers["x-user-id"] ?? "");
      if (adminId) {
        const userRecord = await prisma.user.findUnique({
          where: { id: adminId },
        });

        if (userRecord?.role === "SUPER_ADMIN") {
          return next();
        }
      }
    }

    return res.status(403).json({ error: "Administrator access required" });
  };
};

import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import rateLimit from "express-rate-limit";
import type { Request, Response, Router } from "express";
import { prisma } from "../lib/prisma.js";
import { isSmtpConfigured, sendPasswordResetEmail } from "../lib/email.js";
import { isDatabaseReady, type Store } from "../lib/store.js";
import { signSession } from "../lib/session.js";
import { env } from "../config/env.js";
import { toPublicRole } from "../lib/roles.js";

const resetRequestLimit = rateLimit({
  windowMs: 15 * 60_000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: "Too many reset requests. Please try again later." }),
});

const resetPasswordLimit = rateLimit({
  windowMs: 15 * 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: "Too many password reset attempts. Please try again later." }),
});

const hashResetToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

const resetRequestResponse = {
  success: true,
  message: "If an account exists for that email, password reset instructions will be sent.",
};

const mapUser = (user: {
  id: string;
  name: string;
  email: string;
  role: string;
}) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: toPublicRole(user.role),
});

export const registerAuthRoutes = (router: Router, store: Store) => {
  router.post("/api/auth/register", async (req: Request, res: Response) => {
    const { name, email, password } = req.body ?? {}; // role is never taken from the client
    const marketingOptIn = req.body?.marketingOptIn === true;
    if (!name || !email || !password) {
      return res
        .status(400)
        .json({ error: "Name, email, and password are required." });
    }

    if (await isDatabaseReady()) {
      const normalizedEmail = String(email).toLowerCase();
      const existing = await prisma.user.findUnique({
        where: { email: normalizedEmail },
      });

      if (existing) {
        return res.status(409).json({ error: "User already exists." });
      }

      const passwordHash = await bcrypt.hash(String(password), 10);
      const user = await prisma.user.create({
        data: {
          name: String(name),
          email: normalizedEmail,
          passwordHash,
          role: "CUSTOMER",
          marketingOptIn,
        },
      });

      return res.status(201).json({ user: mapUser(user) });
    }

    const existing = store.users.find(
      (user) => user.email.toLowerCase() === String(email).toLowerCase(),
    );
    if (existing) {
      return res.status(409).json({ error: "User already exists." });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const user: Store["users"][number] = {
      id: `user-${Date.now()}`,
      name: String(name),
      email: String(email).toLowerCase(),
      passwordHash,
      role: "customer",
      marketingOptIn,
    };

    store.users.push(user);
    return res.status(201).json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  });

  router.post("/api/auth/login", async (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};

    if (await isDatabaseReady()) {
      const user = await prisma.user.findUnique({
        where: { email: String(email).toLowerCase() },
      });

      if (!user) {
        return res.status(401).json({ error: "Invalid credentials" });
      }
      if (user.blocked) {
        return res.status(403).json({ error: "This account has been blocked. Contact support for assistance." });
      }

      const passwordMatches = await bcrypt.compare(
        String(password),
        user.passwordHash,
      );
      if (!passwordMatches) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      return res.json({
        user: mapUser(user),
        token: signSession({ id: user.id, role: user.role }),
      });
    }

    const user = store.users.find(
      (entry) => entry.email.toLowerCase() === String(email).toLowerCase(),
    );
    if (!user) {
      return res.status(401).json({ error: "Invalid credentials" });
    }
    if (user.blocked) {
      return res.status(403).json({ error: "This account has been blocked. Contact support for assistance." });
    }

    const passwordMatches = await bcrypt.compare(
      String(password),
      user.passwordHash,
    );
    if (!passwordMatches) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    return res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      token: signSession({ id: user.id, role: user.role }),
    });
  });

  router.post("/api/auth/logout", (_req: Request, res: Response) => {
    res.json({ success: true, message: "Logged out successfully." });
  });

  router.post(
    "/api/auth/request-reset",
    resetRequestLimit,
    async (req: Request, res: Response) => {
      const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return res.status(400).json({ error: "Enter a valid email address." });
      }

      if (!isSmtpConfigured()) {
        return res.status(503).json({ error: "Password recovery is temporarily unavailable. Please contact support." });
      }

      const useDatabase = await isDatabaseReady();
      const user = useDatabase
        ? await prisma.user.findUnique({ where: { email } })
        : store.users.find((entry) => entry.email === email);
      if (!user) return res.json(resetRequestResponse);

      const token = randomBytes(32).toString("hex");
      const tokenHash = hashResetToken(token);
      const expiresAt = new Date(Date.now() + 60 * 60_000);

      if (useDatabase) {
        await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });
        await prisma.passwordResetToken.create({
          data: { userId: user.id, tokenHash, expiresAt },
        });
      } else {
        store.passwordResetTokens = store.passwordResetTokens.filter((entry) => entry.userId !== user.id);
        store.passwordResetTokens.push({ userId: user.id, tokenHash, expiresAt: expiresAt.getTime() });
      }

      const resetUrl = new URL("/reset-password", env.appBaseUrl);
      resetUrl.searchParams.set("token", token);

      try {
        await sendPasswordResetEmail(email, resetUrl.toString());
      } catch (error) {
        if (useDatabase) {
          await prisma.passwordResetToken.deleteMany({ where: { tokenHash } });
        } else {
          store.passwordResetTokens = store.passwordResetTokens.filter((entry) => entry.tokenHash !== tokenHash);
        }
        console.error(
          "Password reset email delivery failed:",
          error instanceof Error ? error.message : String(error),
        );
      }

      return res.json(resetRequestResponse);
    },
  );

  router.post(
    "/api/auth/reset-password",
    resetPasswordLimit,
    async (req: Request, res: Response) => {
      const token = typeof req.body?.token === "string" ? req.body.token : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      if (!/^[a-f0-9]{64}$/.test(token)) {
        return res.status(400).json({ error: "This password reset link is invalid or has expired." });
      }
      if (password.length < 12 || password.length > 128) {
        return res.status(400).json({ error: "Password must be between 12 and 128 characters." });
      }

      const tokenHash = hashResetToken(token);
      const now = new Date();
      const useDatabase = await isDatabaseReady();

      if (useDatabase) {
        const resetRecord = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
        if (!resetRecord || resetRecord.expiresAt <= now) {
          return res.status(400).json({ error: "This password reset link is invalid or has expired." });
        }

        const passwordHash = await bcrypt.hash(password, 12);
        const completed = await prisma.$transaction(async (tx) => {
          const consumed = await tx.passwordResetToken.deleteMany({
            where: { id: resetRecord.id, expiresAt: { gt: now } },
          });
          if (consumed.count !== 1) return false;

          await tx.user.update({
            where: { id: resetRecord.userId },
            data: { passwordHash },
          });
          await tx.passwordResetToken.deleteMany({ where: { userId: resetRecord.userId } });
          return true;
        });
        if (!completed) {
          return res.status(400).json({ error: "This password reset link is invalid or has expired." });
        }
      } else {
        const resetRecord = store.passwordResetTokens.find((entry) => entry.tokenHash === tokenHash);
        if (!resetRecord || resetRecord.expiresAt <= now.getTime()) {
          return res.status(400).json({ error: "This password reset link is invalid or has expired." });
        }

        const user = store.users.find((entry) => entry.id === resetRecord.userId);
        if (!user) {
          return res.status(400).json({ error: "This password reset link is invalid or has expired." });
        }
        user.passwordHash = await bcrypt.hash(password, 12);
        store.passwordResetTokens = store.passwordResetTokens.filter((entry) => entry.userId !== user.id);
      }

      return res.json({ success: true, message: "Password reset successfully. You can now sign in." });
    },
  );
};

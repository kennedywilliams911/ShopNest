import type { Request, Response, Router } from "express";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { parseAddress } from "../lib/address.js";
import { prisma } from "../lib/prisma.js";
import { isDatabaseReady, type Store } from "../lib/store.js";
import { toPublicRole } from "../lib/roles.js";
import { removeUploadedImage, saveUploadedImage } from "../lib/uploads.js";

const mapProfileAddress = (address: {
  recipientName: string;
  phone: string;
  country: string;
  state: string;
  city: string;
  area: string | null;
  streetAddress: string;
  nearestBusStop: string | null;
} | null) => address ? {
  recipientName: address.recipientName,
  phone: address.phone,
  country: "Nigeria" as const,
  state: address.state,
  city: address.city,
  area: address.area ?? "",
  streetAddress: address.streetAddress,
  nearestBusStop: address.nearestBusStop ?? "",
} : null;

export const registerProfileRoutes = (router: Router, store: Store) => {
  router.get("/api/profile", async (req: Request, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required" });

    if (await isDatabaseReady()) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          avatarUrl: true,
          marketingOptIn: true,
          addresses: {
            orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
            take: 1,
          },
        },
      });
      if (!user) return res.status(404).json({ error: "Profile not found." });
      return res.json({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: toPublicRole(user.role),
          avatarUrl: user.avatarUrl,
          marketingOptIn: user.marketingOptIn,
        },
        address: mapProfileAddress(user.addresses[0] ?? null),
      });
    }

    const user = store.users.find((entry) => entry.id === userId);
    if (!user) return res.status(404).json({ error: "Profile not found." });
    return res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl ?? null,
        marketingOptIn: Boolean(user.marketingOptIn),
      },
      address: user.profileAddress ?? null,
    });
  });

  router.patch("/api/profile/marketing-opt-in", async (req: Request, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required" });
    if (typeof req.body?.marketingOptIn !== "boolean") {
      return res.status(400).json({ error: "Choose whether to receive cart reminders." });
    }

    if (await isDatabaseReady()) {
      const user = await prisma.user.update({
        where: { id: userId },
        data: { marketingOptIn: req.body.marketingOptIn },
        select: { marketingOptIn: true },
      });
      return res.json({ marketingOptIn: user.marketingOptIn });
    }

    const user = store.users.find((entry) => entry.id === userId);
    if (!user) return res.status(404).json({ error: "Profile not found." });
    user.marketingOptIn = req.body.marketingOptIn;
    return res.json({ marketingOptIn: user.marketingOptIn });
  });

  router.put("/api/profile", async (req: Request, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required" });

    const name = typeof req.body?.name === "string"
      ? req.body.name.replace(/\s+/g, " ").trim().slice(0, 120)
      : "";
    const email = typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
    const errors: Record<string, string> = {};
    if (name.length < 2) errors.name = "Enter your full name.";
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = "Enter a valid email address.";
    }
    const parsedAddress = parseAddress(req.body?.address);
    if (!parsedAddress.ok) Object.assign(errors, parsedAddress.errors);
    if (Object.keys(errors).length) {
      return res.status(400).json({ error: "Please check your profile details.", errors });
    }
    if (!parsedAddress.ok) {
      return res.status(400).json({ error: "Please check your delivery address." });
    }

    if (await isDatabaseReady()) {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing && existing.id !== userId) {
        return res.status(409).json({ error: "That email address is already in use." });
      }

      const profile = await prisma.$transaction(async (tx) => {
        const user = await tx.user.update({
          where: { id: userId },
          data: { name, email },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            avatarUrl: true,
            marketingOptIn: true,
          },
        });
        const address = await tx.address.findFirst({
          where: { userId },
          orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
        });
        const addressData = {
          ...parsedAddress.address,
          area: parsedAddress.address.area ?? null,
          nearestBusStop: parsedAddress.address.nearestBusStop ?? null,
          userId,
          isDefault: true,
        };
        const savedAddress = address
          ? await tx.address.update({ where: { id: address.id }, data: addressData })
          : await tx.address.create({ data: addressData });
        return { user, address: savedAddress };
      });

      return res.json({
        user: {
          id: profile.user.id,
          name: profile.user.name,
          email: profile.user.email,
          role: toPublicRole(profile.user.role),
          avatarUrl: profile.user.avatarUrl,
          marketingOptIn: profile.user.marketingOptIn,
        },
        address: mapProfileAddress(profile.address),
      });
    }

    const user = store.users.find((entry) => entry.id === userId);
    if (!user) return res.status(404).json({ error: "Profile not found." });
    const emailOwner = store.users.find(
      (entry) => entry.id !== userId && entry.email.toLowerCase() === email,
    );
    if (emailOwner) return res.status(409).json({ error: "That email address is already in use." });

    user.name = name;
    user.email = email;
    user.profileAddress = parsedAddress.address;
    if (req.user) {
      req.user.name = name;
      req.user.email = email;
    }
    return res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl ?? null,
        marketingOptIn: Boolean(user.marketingOptIn),
      },
      address: user.profileAddress,
    });
  });

  router.post("/api/profile/avatar", async (req: Request, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required" });

    let avatarUrl: string;
    try {
      avatarUrl = await saveUploadedImage(req.body?.image);
    } catch (error) {
      return res.status(400).json({
        error: error instanceof Error ? error.message : "Could not save profile image.",
      });
    }

    let oldAvatarUrl: string | null | undefined;
    try {
      if (await isDatabaseReady()) {
        const user = await prisma.user.findUnique({ where: { id: userId }, select: { avatarUrl: true } });
        if (!user) {
          await removeUploadedImage(avatarUrl);
          return res.status(404).json({ error: "Profile not found." });
        }
        oldAvatarUrl = user.avatarUrl;
        await prisma.user.update({ where: { id: userId }, data: { avatarUrl } });
      } else {
        const user = store.users.find((entry) => entry.id === userId);
        if (!user) {
          await removeUploadedImage(avatarUrl);
          return res.status(404).json({ error: "Profile not found." });
        }
        oldAvatarUrl = user.avatarUrl;
        user.avatarUrl = avatarUrl;
      }
    } catch (error) {
      await removeUploadedImage(avatarUrl);
      throw error;
    }

    await removeUploadedImage(oldAvatarUrl);
    return res.json({ avatarUrl });
  });

  router.delete("/api/profile/avatar", async (req: Request, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required" });

    let oldAvatarUrl: string | null | undefined;
    if (await isDatabaseReady()) {
      const user = await prisma.user.findUnique({ where: { id: userId }, select: { avatarUrl: true } });
      if (!user) return res.status(404).json({ error: "Profile not found." });
      oldAvatarUrl = user.avatarUrl;
      await prisma.user.update({ where: { id: userId }, data: { avatarUrl: null } });
    } else {
      const user = store.users.find((entry) => entry.id === userId);
      if (!user) return res.status(404).json({ error: "Profile not found." });
      oldAvatarUrl = user.avatarUrl;
      user.avatarUrl = null;
    }

    await removeUploadedImage(oldAvatarUrl);
    return res.json({ avatarUrl: null });
  });

  router.post("/api/profile/password", async (req: Request, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required" });
    const currentPassword = req.body?.currentPassword;
    const newPassword = req.body?.newPassword;
    if (typeof currentPassword !== "string" || !currentPassword) {
      return res.status(400).json({ error: "Enter your current password." });
    }
    if (typeof newPassword !== "string" || newPassword.length < 12 || newPassword.length > 128) {
      return res.status(400).json({ error: "New password must be between 12 and 128 characters." });
    }

    const databaseReady = await isDatabaseReady();
    const user = await (databaseReady
      ? prisma.user.findUnique({ where: { id: userId } })
      : Promise.resolve(store.users.find((entry) => entry.id === userId) ?? null));
    if (!user) return res.status(404).json({ error: "Profile not found." });
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      return res.status(403).json({ error: "Your current password is incorrect." });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    if (databaseReady) {
      await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: userId }, data: { passwordHash } });
        await tx.passwordResetToken.deleteMany({ where: { userId } });
      });
    } else {
      const memoryUser = store.users.find((entry) => entry.id === userId);
      if (!memoryUser) return res.status(404).json({ error: "Profile not found." });
      memoryUser.passwordHash = passwordHash;
      store.passwordResetTokens = store.passwordResetTokens.filter((entry) => entry.userId !== userId);
    }
    return res.json({ message: "Password updated successfully." });
  });

  router.delete("/api/profile", async (req: Request, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required" });
    const password = req.body?.password;
    if (typeof password !== "string" || !password) {
      return res.status(400).json({ error: "Enter your password to delete your account." });
    }

    const databaseReady = await isDatabaseReady();
    const user = await (databaseReady
      ? prisma.user.findUnique({ where: { id: userId } })
      : Promise.resolve(store.users.find((entry) => entry.id === userId) ?? null));
    if (!user) return res.status(404).json({ error: "Profile not found." });
    if (
      user.role === "SUPER_ADMIN" ||
      user.role === "STORE_ADMIN" ||
      user.role === "super_admin" ||
      user.role === "store_admin"
    ) {
      return res.status(403).json({ error: "Administrator and store-owner accounts cannot be deleted here." });
    }
    if (!(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(403).json({ error: "Your password is incorrect." });
    }

    const oldAvatarUrl = user.avatarUrl;
    const anonymizedEmail = `deleted-${randomUUID()}@account.invalid`;
    const passwordHash = await bcrypt.hash(randomUUID(), 10);
    if (databaseReady) {
      await prisma.$transaction(async (tx) => {
        await tx.address.deleteMany({ where: { userId } });
        await tx.cart.deleteMany({ where: { userId } });
        await tx.wishlist.deleteMany({ where: { userId } });
        await tx.review.deleteMany({ where: { userId } });
        await tx.passwordResetToken.deleteMany({ where: { userId } });
        await tx.user.update({
          where: { id: userId },
          data: {
            name: "Deleted account",
            email: anonymizedEmail,
            passwordHash,
            avatarUrl: null,
            blocked: true,
          },
        });
      });
    } else {
      const memoryUser = store.users.find((entry) => entry.id === userId);
      if (!memoryUser) return res.status(404).json({ error: "Profile not found." });
      memoryUser.name = "Deleted account";
      memoryUser.email = anonymizedEmail;
      memoryUser.passwordHash = passwordHash;
      memoryUser.avatarUrl = null;
      memoryUser.blocked = true;
      memoryUser.profileAddress = undefined;
      store.carts = store.carts.filter((cart) => cart.userId !== userId);
      store.wishlistItems = store.wishlistItems.filter(
        (item) => item.userId !== userId,
      );
      store.reviews = store.reviews.filter((review) => review.userId !== userId);
      store.passwordResetTokens = store.passwordResetTokens.filter((entry) => entry.userId !== userId);
    }
    await removeUploadedImage(oldAvatarUrl);
    return res.json({ message: "Your account has been deleted." });
  });
};

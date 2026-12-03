import type { Request, Response, Router } from "express";
import { randomBytes } from "node:crypto";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import {
  initializeTransaction,
  isValidWebhookSignature,
  paystackConfigured,
  verifyTransaction,
} from "../lib/paystack.js";
import { isDatabaseReady, type Store } from "../lib/store.js";

type Order = {
  id: string;
  orderNumber: string;
  userId: string;
  total: number;
  upfrontAmount: number;
  amountPaid: number;
  deliveryBalance: number;
  isPreOrder: boolean;
  paid: boolean;
  paymentMethod: string;
};

const userIdOf = (req: Request) => String(req.headers["x-user-id"] ?? "");

// A fresh reference per attempt (Paystack rejects reused references). The order
// number is recoverable from it; random bytes make the callback reference a
// capability that can be verified after returning from Paystack without login.
const makeReference = (orderNumber: string) =>
  `${orderNumber}_${randomBytes(16).toString("hex")}`;
const orderNumberOf = (reference: string) =>
  reference.includes("_") ? reference.slice(0, reference.lastIndexOf("_")) : reference;

export const registerPaymentRoutes = (router: Router, store: Store) => {
  const findUser = async (id: string) => {
    if (!id) return null;
    if (await isDatabaseReady()) {
      const u = await prisma.user.findUnique({
        where: { id },
        select: { id: true, email: true, blocked: true },
      });
      if (u) return { id: u.id, email: u.email, blocked: u.blocked };
    }
    const m = store.users.find((e) => e.id === id);
    return m ? { id: m.id, email: m.email, blocked: Boolean(m.blocked) } : null;
  };

  const findOrder = async (where: { id?: string; orderNumber?: string }): Promise<Order | null> => {
    if (await isDatabaseReady()) {
      const o = await prisma.order.findFirst({ where });
      return o
        ? {
            id: o.id,
            orderNumber: o.orderNumber,
            userId: o.userId,
            total: Number(o.total),
            upfrontAmount: Number(o.upfrontAmount) || Number(o.total),
            amountPaid: Number(o.amountPaid),
            deliveryBalance: Number(o.deliveryBalance),
            isPreOrder: Boolean(o.isPreOrder),
            paid: o.paymentStatus === "SUCCESS",
            paymentMethod: o.paymentMethod,
          }
        : null;
    }
    const o = store.orders.find((e) =>
      where.id ? e.id === where.id : e.orderNumber === where.orderNumber,
    );
    return o
      ? {
          id: o.id,
          orderNumber: o.orderNumber,
          userId: o.userId,
          total: o.total,
          upfrontAmount: o.upfrontAmount ?? o.total,
          amountPaid: o.amountPaid ?? 0,
          deliveryBalance: o.deliveryBalance ?? 0,
          isPreOrder: Boolean(o.isPreOrder),
          paid: o.paymentStatus === "success",
          paymentMethod: o.paymentMethod,
        }
      : null;
  };

  const markPaid = async (order: Order) => {
    if (order.paid) return;
    const partial = order.deliveryBalance > 0;
    if (await isDatabaseReady()) {
      await prisma.order.update({
        where: { id: order.id },
        data: {
          status: partial ? "PROCESSING" : "PAID",
          paymentStatus: partial ? "PARTIAL" : "SUCCESS",
          amountPaid: partial ? order.upfrontAmount : order.total,
        },
      });
      return;
    }
    const o = store.orders.find((e) => e.id === order.id);
    if (o) {
      const partial = order.deliveryBalance > 0;
      o.status = partial ? "processing" : "paid";
      o.paymentStatus = partial ? "partial" : "success";
      o.amountPaid = partial ? order.upfrontAmount : order.total;
    }
  };

  const kobo = (naira: number) => Math.round(naira * 100);

  router.post("/api/payments/initialize", async (req: Request, res: Response) => {
    const user = await findUser(userIdOf(req));
    if (!user) return res.status(401).json({ error: "Authentication required" });
    if (user.blocked) {
      return res.status(403).json({ error: "This account has been blocked. Contact support for assistance." });
    }
    if (!paystackConfigured()) {
      return res.status(503).json({ error: "Payments are not configured yet." });
    }

    const order = await findOrder({ id: String(req.body?.orderId ?? "") });
    if (!order || order.userId !== user.id) {
      return res.status(404).json({ error: "Order not found." });
    }
    if (order.paymentMethod === "PAY_ON_DELIVERY") {
      return res.status(409).json({ error: "This order is set to pay on delivery." });
    }
    if (order.paid) return res.status(409).json({ error: "Order is already paid." });
    if (order.deliveryBalance > 0 && order.amountPaid >= order.upfrontAmount) {
      return res.status(409).json({
        error: "The first installment is already paid. The remaining balance is due on delivery.",
      });
    }

    const reference = makeReference(order.orderNumber);
    try {
      const tx = await initializeTransaction({
        email: user.email,
        amountKobo: kobo(order.upfrontAmount || order.total),
        reference,
        callbackUrl: `${env.frontendOrigin}/orders/${encodeURIComponent(reference)}`,
      });
      return res.json({ authorizationUrl: tx.authorization_url, reference });
    } catch (e) {
      return res.status(502).json({ error: "Could not start payment. Please try again." });
    }
  });

  router.get("/api/payments/verify/:reference", async (req: Request, res: Response) => {
    const reference = String(req.params.reference);
    const order = await findOrder({ orderNumber: orderNumberOf(reference) });
    if (!order) return res.status(404).json({ error: "Order not found." });
    if (order.paid) {
      return res.json({
        orderNumber: order.orderNumber,
        paid: true,
        partial: false,
        balanceDue: 0,
      });
    }
    if (order.deliveryBalance > 0 && order.amountPaid >= order.upfrontAmount) {
      return res.json({
        orderNumber: order.orderNumber,
        paid: true,
        partial: true,
        balanceDue: order.deliveryBalance,
      });
    }
    if (!paystackConfigured()) {
      return res.status(503).json({ error: "Payments are not configured yet." });
    }

    try {
      const tx = await verifyTransaction(reference);
      const ok =
        tx.reference === reference &&
        tx.status === "success" &&
        tx.currency === "NGN" &&
        tx.amount === kobo(order.upfrontAmount || order.total);
      if (ok) await markPaid(order);
      return res.json({
        orderNumber: order.orderNumber,
        paid: ok,
        partial: ok && order.deliveryBalance > 0,
        balanceDue: ok ? order.deliveryBalance : 0,
        gatewayStatus: tx.status,
      });
    } catch {
      return res.status(502).json({ error: "Could not confirm payment. Please try again." });
    }
  });

  router.post("/api/webhooks/paystack", async (req: Request, res: Response) => {
    const raw: Buffer | undefined = (req as Request & { rawBody?: Buffer }).rawBody;
    const signature = String(req.headers["x-paystack-signature"] ?? "");
    if (!raw || !isValidWebhookSignature(raw, signature)) {
      return res.status(401).json({ error: "Invalid signature" });
    }

    const event = req.body as {
      event?: string;
      data?: { reference?: string; amount?: number; currency?: string; status?: string };
    };
    if (event.event === "charge.success" && event.data?.reference) {
      const order = await findOrder({ orderNumber: orderNumberOf(event.data.reference) });
      if (
        order &&
        event.data.status === "success" &&
        event.data.currency === "NGN" &&
        event.data.amount === kobo(order.upfrontAmount || order.total)
      ) {
        await markPaid(order);
      }
    }
    return res.json({ received: true });
  });
};

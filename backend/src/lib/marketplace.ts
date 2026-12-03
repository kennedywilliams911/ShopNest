import crypto from "node:crypto";

export type CartLineInput = {
  id: string;
  name: string;
  unitPrice: number;
  quantity: number;
  discount?: number;
};

export type CouponConfig = {
  code: string;
  type: "percentage" | "fixed";
  value: number;
  minOrderValue?: number;
  maxDiscount?: number;
  expiresAt?: Date;
};

export const createOrderNumber = (prefix = "MH") => {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const random = Math.floor(Math.random() * 9000 + 1000);
  return `${prefix}${stamp}${random}`;
};

export const calculateCartTotal = (
  lines: CartLineInput[],
  shipping = 0,
  taxRate = 0.07,
) => {
  const baseSubtotal = lines.reduce(
    (sum, line) => sum + line.unitPrice * line.quantity,
    0,
  );
  const discountTotal = lines.reduce(
    (sum, line) => sum + (line.discount ?? 0) * line.quantity,
    0,
  );
  const subtotal = Math.max(0, baseSubtotal - discountTotal);
  const tax = Math.round(subtotal * taxRate);
  const total = subtotal + shipping + tax;

  return {
    subtotal,
    discountTotal,
    shipping,
    tax,
    total,
  };
};

export const calculatePreOrderInstallments = ({
  total,
  subtotal,
  preOrderSubtotal,
  discount = 0,
}: {
  total: number;
  subtotal: number;
  preOrderSubtotal: number;
  discount?: number;
}) => {
  if (preOrderSubtotal <= 0) {
    return { upfrontAmount: total, deliveryBalance: 0 };
  }

  const discountShare =
    subtotal > 0
      ? Math.min(preOrderSubtotal, Math.max(0, discount) * (preOrderSubtotal / subtotal))
      : 0;
  const preorderItemBalance =
    Math.round((preOrderSubtotal - discountShare) * 50) / 100;
  const deliveryBalance = Math.min(Math.max(0, total), preorderItemBalance);

  return {
    upfrontAmount: Math.max(0, total - deliveryBalance),
    deliveryBalance,
  };
};

export const validateCoupon = (coupon: CouponConfig, orderTotal: number) => {
  const now = Date.now();
  const isExpired = coupon.expiresAt ? coupon.expiresAt.getTime() < now : false;
  const minOrderValue = coupon.minOrderValue ?? 0;

  if (isExpired || orderTotal < minOrderValue) {
    return { valid: false, discount: 0 };
  }

  if (coupon.type === "fixed") {
    const discount = Math.min(coupon.value, coupon.maxDiscount ?? coupon.value);
    return { valid: true, discount };
  }

  const percentageDiscount = (orderTotal * coupon.value) / 100;
  const discount = Math.min(
    percentageDiscount,
    coupon.maxDiscount ?? percentageDiscount,
  );
  return { valid: true, discount: Math.round(discount) };
};

export const verifyPaystackSignature = (payload: string, secret: string) => {
  const hash = crypto
    .createHmac("sha512", secret)
    .update(payload, "utf8")
    .digest("hex");
  return hash;
};

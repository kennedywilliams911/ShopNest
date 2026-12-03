export type Order = {
  id: string;
  orderNumber: string;
  createdAt?: string;
  items?: { productName?: string; name?: string; quantity: number; image?: string | null }[];
  subtotal: number; shipping: number; tax: number; total: number;
  upfrontAmount?: number;
  amountPaid?: number;
  deliveryBalance?: number;
  isPreOrder?: boolean;
  status: string; paymentStatus: string;
  paymentMethod?: "PAY_BEFORE_DELIVERY" | "PAY_ON_DELIVERY";
  shippingAddress?: { recipientName: string; streetAddress: string; city: string; state: string } | null;
};

export const isPaid = (o: Pick<Order, "paymentStatus">) => o.paymentStatus.toLowerCase() === "success";

export const canCancelOrder = (
  order: Pick<Order, "status" | "paymentStatus" | "createdAt">,
) => {
  const createdAt = Date.parse(order.createdAt ?? "");
  const now = Date.now();
  return (
    ["pending", "processing"].includes(order.status.toLowerCase()) &&
    ["pending", "failed"].includes(order.paymentStatus.toLowerCase()) &&
    Number.isFinite(createdAt) &&
    createdAt <= now &&
    now - createdAt < 24 * 60 * 60 * 1000
  );
};

export function estimatedDelivery(createdAt?: string): string {
  if (!createdAt) return "Estimated delivery: within 3–5 days";

  const start = new Date(createdAt);
  if (Number.isNaN(start.getTime())) return "Estimated delivery: within 3–5 days";
  const earliest = new Date(start);
  const latest = new Date(start);
  earliest.setDate(earliest.getDate() + 3);
  latest.setDate(latest.getDate() + 5);

  const format = new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `Estimated delivery: ${format.format(earliest)} – ${format.format(latest)}`;
}

/** Starts a Paystack payment for an order and sends the browser to Paystack. */
export async function startPayment(authFetch: (p: string, i?: RequestInit) => Promise<Response>, orderId: string) {
  const res = await authFetch("/api/payments/initialize", { method: "POST", body: JSON.stringify({ orderId }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? "Could not start payment.");

  const paymentUrl =
    data?.authorizationUrl ??
    data?.authorization_url ??
    data?.checkoutUrl ??
    data?.checkout_url ??
    data?.url ??
    data?.link ??
    data?.paymentUrl ??
    data?.payment_url;

  if (!paymentUrl || typeof paymentUrl !== "string") {
    throw new Error("The payment provider did not return a valid checkout URL.");
  }

  window.location.href = paymentUrl;
}

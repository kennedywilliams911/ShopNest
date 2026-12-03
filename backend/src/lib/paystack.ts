import crypto from "node:crypto";
import { env } from "../config/env.js";

// Override only for sandbox/testing against a Paystack stand-in.
const BASE = process.env.PAYSTACK_BASE_URL ?? "https://api.paystack.co";

export const paystackConfigured = () => Boolean(env.paystackSecretKey);

type PaystackResponse<T> = { status: boolean; message: string; data: T };

const call = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.paystackSecretKey}`,
      "Content-Type": "application/json",
    },
  });
  const body = (await res.json().catch(() => null)) as PaystackResponse<T> | null;
  if (!res.ok || !body?.status) {
    throw new Error(body?.message ?? `Paystack request failed (${res.status})`);
  }
  return body.data;
};

export const initializeTransaction = (p: {
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl: string;
}) =>
  call<{ authorization_url: string; reference: string }>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: p.email,
      amount: p.amountKobo,
      currency: "NGN",
      reference: p.reference,
      callback_url: p.callbackUrl,
    }),
  });

export const verifyTransaction = (reference: string) =>
  call<{ status: string; amount: number; currency: string; reference: string }>(
    `/transaction/verify/${encodeURIComponent(reference)}`,
  );

/** Paystack signs the raw request body with HMAC-SHA512 using the secret key. */
export const isValidWebhookSignature = (raw: Buffer, signature: string) => {
  if (!env.paystackSecretKey || !signature) return false;
  const expected = crypto.createHmac("sha512", env.paystackSecretKey).update(raw).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

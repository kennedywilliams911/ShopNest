"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { useLoading } from "@/components/global-loader";
import { useCart } from "@/lib/cart";
import { naira } from "@/lib/format";
import { estimate } from "@/lib/totals";
import { startPayment } from "@/lib/payments";
import { AddressFields } from "@/components/address-fields";
import { emptyAddress, loadAddress, saveAddress, validateAddress, type AddressErrors, type AddressForm } from "@/lib/address";
import { AnalyticsEvent } from "@/components/analytics-event";
import { cartReminderAttribution, trackAnalyticsEvent } from "@/lib/analytics";

type PaymentMethod = "PAY_BEFORE_DELIVERY" | "PAY_ON_DELIVERY";

export default function CheckoutPage() {
  const { user, ready, authFetch } = useAuth();
  const { items, subtotal, clear } = useCart();
  const { withLoading } = useLoading();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressSaved, setAddressSaved] = useState(false);
  const [hasSavedAddress, setHasSavedAddress] = useState(false);
  const [editingAddress, setEditingAddress] = useState(true);
  const [savedDeliveryAddress, setSavedDeliveryAddress] =
    useState<AddressForm | null>(null);
  const [error, setError] = useState("");
  const t = estimate(subtotal);
  const isPreOrder = items.some((item) => item.isPreOrder);
  const preOrderSubtotal = items.reduce(
    (sum, item) => sum + (item.isPreOrder ? item.unitPrice * item.quantity : 0),
    0,
  );
  const deliveryBalance = isPreOrder
    ? Math.min(t.total, Math.round(preOrderSubtotal * 50) / 100)
    : 0;
  const amountDueNow = t.total - deliveryBalance;
  const [addr, setAddr] = useState<AddressForm>(emptyAddress());
  const [addrErrors, setAddrErrors] = useState<AddressErrors>({});
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("PAY_BEFORE_DELIVERY");

  useEffect(() => {
    if (ready && !user) router.replace("/login?next=/checkout");
  }, [ready, user, router]);

  // Start from the last address used on this device, else just the account name.
  useEffect(() => {
    if (!user) return;
    const deviceAddress = loadAddress();
    const hasValidDeviceAddress =
      deviceAddress !== null &&
      Object.keys(validateAddress(deviceAddress)).length === 0;
    setAddr(deviceAddress ?? emptyAddress(user.name));
    setSavedDeliveryAddress(deviceAddress);
    setHasSavedAddress(hasValidDeviceAddress);
    setEditingAddress(!hasValidDeviceAddress);
    let active = true;
    void (async () => {
      try {
        const response = await authFetch("/api/profile");
        if (!response.ok) {
          if (active) setError("Could not load your saved profile address. Your device-saved address is still available.");
          return;
        }
        const data = await response.json();
        if (active && data.address) {
          const profileAddress = { ...emptyAddress(user.name), ...data.address };
          const hasValidProfileAddress =
            Object.keys(validateAddress(profileAddress)).length === 0;
          setAddr(profileAddress);
          setSavedDeliveryAddress(profileAddress);
          saveAddress(profileAddress);
          setHasSavedAddress(hasValidProfileAddress);
          setEditingAddress(!hasValidProfileAddress);
        }
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error
            ? `Could not load your saved profile address: ${cause.message}`
            : "Could not load your saved profile address. Your device-saved address is still available.");
        }
      }
    })();
    return () => { active = false; };
  }, [user, authFetch]);

  async function persistDeliveryDetails() {
    if (!user) throw new Error("Sign in to save delivery details.");
    const response = await authFetch("/api/profile", {
      method: "PUT",
      body: JSON.stringify({ name: user.name, email: user.email, address: addr }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (data?.errors) setAddrErrors(data.errors);
      throw new Error(data?.error ?? "Could not save your delivery details.");
    }

    const savedAddress = {
      ...emptyAddress(user.name),
      ...(data.address ?? addr),
    };
    setAddr(savedAddress);
    setSavedDeliveryAddress(savedAddress);
    saveAddress(savedAddress);
    setHasSavedAddress(true);
    setEditingAddress(false);
    setAddressSaved(true);
  }

  async function saveDeliveryDetails() {
    if (!user) {
      router.replace("/login?next=/checkout");
      return;
    }
    const found = validateAddress(addr);
    setAddrErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      setError("Please fix the highlighted fields.");
      document.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }

    setSavingAddress(true);
    setAddressSaved(false);
    setError("");
    try {
      await withLoading(persistDeliveryDetails);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save your delivery details.",
      );
    } finally {
      setSavingAddress(false);
    }
  }

  async function placeOrder() {
    if (!user) {
      router.replace("/login?next=/checkout");
      return;
    }
    const found = validateAddress(addr);
    setAddrErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      setError("Please fix the highlighted fields.");
      document.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await withLoading(async () => {
        // 1. Make the server cart match this cart (the API prices from its own catalogue).
        const current = await authFetch("/api/cart");
        if (current.ok) {
          const { cart } = await current.json();
          for (const it of cart?.items ?? []) {
            await authFetch(`/api/cart/${encodeURIComponent(it.productId)}`, { method: "DELETE" });
          }
        }
        for (const i of items) {
          const r = await authFetch("/api/cart", {
            method: "POST",
            body: JSON.stringify({
              productId: i.id,
              slug: i.slug,
              name: i.name,
              price: i.unitPrice,
              quantity: i.quantity,
            }),
          });
          if (!r.ok) {
            const data = await r.json().catch(() => ({}));
            throw new Error(
              data?.error ?? `Couldn't add “${i.name}” to your order.`,
            );
          }
        }
        await persistDeliveryDetails();
        // 2. Create the order, then hand off to Paystack only for prepaid orders.
        const res = await authFetch("/api/checkout", {
          method: "POST",
          body: JSON.stringify({
            address: addr,
            paymentMethod: isPreOrder ? "PAY_BEFORE_DELIVERY" : paymentMethod,
            cartReminderId: cartReminderAttribution.read(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (data?.errors) setAddrErrors(data.errors);
          throw new Error(data?.error ?? "Couldn't place your order.");
        }

        const orderId = data?.order?.id ?? data?.id ?? data?.orderId;
        if (!orderId) {
          throw new Error("The checkout response did not include an order id.");
        }

        trackAnalyticsEvent("purchase", { orderId });
        cartReminderAttribution.clear();
        clear();
        if (!isPreOrder && paymentMethod === "PAY_ON_DELIVERY") {
          router.replace("/orders");
          return;
        }
        try {
          await startPayment(authFetch, orderId);
        } catch (e) {
          // Order exists but payment didn't start: the orders page can retry it.
          router.replace("/orders");
          return;
        }
      });
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "We couldn't reach the server. Check your connection, then check My Orders before trying again to avoid a duplicate order."
          : e instanceof Error
            ? e.message
            : "Something went wrong.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!ready || !user) return <main className="container-shell min-h-[50vh] py-12"><p>Loading…</p></main>;

  if (items.length === 0) {
    return (
      <main className="container-shell py-10 sm:py-16">
        <div className="rounded-panel bg-mist p-6 text-center sm:p-10">
          <h1 className="font-display text-2xl font-bold">Nothing to check out</h1>
          <Link href="/products" className="mt-5 inline-flex min-h-12 items-center justify-center rounded-full bg-danfo px-6 py-3 font-semibold text-ink">Browse products</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="container-shell py-8 sm:py-12">
      <AnalyticsEvent eventType="checkout_start" />
      <h1 className="font-display text-2xl font-bold sm:text-3xl">Checkout</h1>
      <p className="mt-2 break-words text-sm text-ink/70 sm:text-base">Signed in as {user.email}</p>
      <div className="mt-5 grid gap-6 sm:mt-8 sm:gap-10 lg:grid-cols-[1.3fr_0.7fr]">
        <div className="space-y-7 sm:space-y-10">
          <section aria-labelledby="delivery-h">
            <h2 id="delivery-h" className="font-display text-lg font-bold sm:text-xl">Where should we deliver?</h2>
            {hasSavedAddress && !editingAddress ? (
              <div className="mt-5 flex flex-wrap items-start justify-between gap-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:p-5">
                <address className="not-italic leading-6">
                  <span className="block font-semibold">{addr.recipientName}</span>
                  <span className="block">{addr.phone}</span>
                  <span className="block">
                    {[addr.streetAddress, addr.area, addr.nearestBusStop, addr.city, addr.state]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </address>
                <button
                  type="button"
                  onClick={() => {
                    setEditingAddress(true);
                    setAddressSaved(false);
                  }}
                  className="min-h-11 rounded-full border border-lagoon/25 px-5 py-2 font-semibold text-lagoon transition hover:bg-lagoon/10"
                >
                  Change address
                </button>
                {addressSaved && (
                  <p role="status" className="w-full text-sm font-medium text-lagoon">
                    Delivery details saved for future orders.
                  </p>
                )}
              </div>
            ) : (
              <>
                <div className="mt-5">
                  <AddressFields
                    value={addr}
                    errors={addrErrors}
                    onChange={(nextAddress) => {
                      setAddr(nextAddress);
                      setAddrErrors({});
                      setAddressSaved(false);
                      setError("");
                    }}
                  />
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void saveDeliveryDetails()}
                    disabled={savingAddress || busy}
                    className="min-h-11 rounded-full border border-lagoon/25 px-5 py-2 font-semibold text-lagoon transition hover:bg-lagoon/10 disabled:opacity-60"
                  >
                    {savingAddress ? "Saving details…" : "Save delivery details"}
                  </button>
                  {hasSavedAddress && (
                    <button
                      type="button"
                      onClick={() => {
                        setAddr(savedDeliveryAddress ?? addr);
                        setEditingAddress(false);
                        setAddrErrors({});
                        setError("");
                      }}
                      className="min-h-11 rounded-full px-4 py-2 font-semibold text-ink/70 transition hover:bg-lagoon/10"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
          <section aria-labelledby="items-h">
            <h2 id="items-h" className="font-display text-lg font-bold sm:text-xl">Your items</h2>
            <ul className="mt-2 divide-y divide-lagoon/15">
              {items.map((i) => (
                <li key={i.id} className="flex items-start justify-between gap-3 py-4 text-sm sm:text-base">
                  <span className="min-w-0 break-words font-medium">{i.name} <span className="text-ink/60">× {i.quantity}</span></span>
                  <span className="shrink-0 text-right font-bold">{naira(i.unitPrice * i.quantity)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <aside className="gradient-poster h-fit rounded-[28px] p-1.5 sm:rounded-[32px] sm:p-2 lg:sticky lg:top-28">
          <div className="glass rounded-[22px] p-4 sm:rounded-[26px] sm:p-6">
            <dl className="space-y-3 text-white/90">
              <div className="flex items-baseline justify-between gap-4"><dt>Subtotal</dt><dd className="shrink-0 text-right font-semibold">{naira(subtotal)}</dd></div>
              <div className="flex items-baseline justify-between gap-4"><dt>Delivery</dt><dd className="shrink-0 text-right font-semibold">{naira(t.shipping)}</dd></div>
              <div className="flex items-baseline justify-between gap-4"><dt>Tax</dt><dd className="shrink-0 text-right font-semibold">{naira(t.tax)}</dd></div>
              <div className="flex items-baseline justify-between gap-4 border-t border-white/30 pt-3 text-lg font-bold text-white"><dt>Total</dt><dd className="shrink-0 text-right">{naira(t.total)}</dd></div>
            </dl>
            {isPreOrder ? (
              <div className="mt-6 rounded-2xl border border-white/30 bg-white/10 p-4 text-white">
                <h2 className="font-display text-lg font-bold">Pre-order installment plan</h2>
                <p className="mt-2 text-sm text-white/80">
                  Pay {naira(amountDueNow)} now. The remaining {naira(deliveryBalance)} is due when your item is delivered. Regular items, delivery, and tax are included in today&apos;s payment.
                </p>
              </div>
            ) : (
              <fieldset className="mt-6 space-y-3 text-white">
                <legend className="mb-3 font-display text-lg font-bold">Choose how to pay</legend>
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white/30 bg-white/10 p-4">
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="PAY_BEFORE_DELIVERY"
                    checked={paymentMethod === "PAY_BEFORE_DELIVERY"}
                    onChange={() => setPaymentMethod("PAY_BEFORE_DELIVERY")}
                    className="mt-1 size-4 shrink-0 accent-danfo"
                  />
                  <span>
                    <span className="block font-semibold">Pay before delivery</span>
                    <span className="mt-1 block text-sm text-white/75">Pay securely now with Paystack.</span>
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white/30 bg-white/10 p-4">
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="PAY_ON_DELIVERY"
                    checked={paymentMethod === "PAY_ON_DELIVERY"}
                    onChange={() => setPaymentMethod("PAY_ON_DELIVERY")}
                    className="mt-1 size-4 shrink-0 accent-danfo"
                  />
                  <span>
                    <span className="block font-semibold">Pay on delivery</span>
                    <span className="mt-1 block text-sm text-white/75">Pay when your order arrives.</span>
                  </span>
                </label>
              </fieldset>
            )}
            {error && <p role="alert" className="mt-4 rounded-xl bg-white/90 px-3 py-2 text-sm font-medium text-zobo-700">{error}</p>}
            <button onClick={placeOrder} disabled={busy} className="mt-6 min-h-12 w-full rounded-full bg-danfo px-4 py-3 font-semibold text-ink transition hover:bg-danfo-600 disabled:opacity-60">
              {busy ? !isPreOrder && paymentMethod === "PAY_ON_DELIVERY" ? "Placing order…" : "Preparing payment…" : !isPreOrder && paymentMethod === "PAY_ON_DELIVERY" ? "Place order" : isPreOrder ? `Pay ${naira(amountDueNow)} with Paystack` : "Pay with Paystack"}
            </button>
            <p className="mt-3 text-xs text-white/75">
              {isPreOrder
                ? "Your delivery balance will be collected by staff when the item is delivered."
                : paymentMethod === "PAY_ON_DELIVERY"
                ? "Your payment will be collected when your order is delivered."
                : "You’ll be taken to Paystack to pay securely, then brought back here."}
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}

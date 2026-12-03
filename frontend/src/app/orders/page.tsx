"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { naira } from "@/lib/format";
import { productImageUrl } from "@/lib/data";
import { canCancelOrder, isPaid, startPayment, type Order } from "@/lib/payments";
import { estimatedDelivery } from "@/lib/payments";

export default function OrdersPage() {
  const { user, ready, authFetch } = useAuth();
  const router = useRouter();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState("");
  const [paying, setPaying] = useState("");
  const [cancelling, setCancelling] = useState("");
  const [pendingCancel, setPendingCancel] = useState<Order | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (!user) { router.replace("/login?next=/orders"); return; }
    (async () => {
      const res = await authFetch("/api/orders");
      if (!res.ok) { setError("Couldn’t load your orders."); return; }
      const data = await res.json();
      setOrders([...(data.orders as Order[])].reverse());
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user]);

  async function pay(id: string) {
    setPaying(id); setError("");
    try { await startPayment(authFetch, id); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not start payment."); setPaying(""); }
  }

  async function cancel(order: Order) {
    setCancelling(order.id);
    setError("");
    try {
      const response = await authFetch(`/api/orders/${encodeURIComponent(order.id)}/cancel`, {
        method: "POST",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error ?? "Could not cancel this order.");
      setOrders((current) =>
        current?.map((entry) =>
          entry.id === order.id ? { ...entry, status: "cancelled" } : entry,
        ) ?? current,
      );
      setPendingCancel(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not cancel this order.");
    } finally {
      setCancelling("");
    }
  }

  return (
    <main className="container-shell pt-7 sm:pt-10">
      <h1 className="font-display text-2xl font-bold sm:text-3xl">Your orders</h1>
      {error && <p role="alert" className="mt-4 rounded-xl bg-zobo/10 px-4 py-2 font-medium text-zobo-700">{error}</p>}
      {orders === null && !error && <p className="mt-6 text-ink/70">Loading…</p>}
      {orders?.length === 0 && (
        <div className="mt-6 rounded-panel bg-mist p-6 text-center sm:mt-8 sm:p-10">
          <p className="font-display text-xl font-bold">No orders yet</p>
          <Link href="/products" className="mt-5 inline-flex min-h-12 items-center justify-center rounded-full bg-danfo px-6 py-3 font-semibold text-ink">Start shopping</Link>
        </div>
      )}
      <ul className="mt-8 space-y-4">
        {orders?.map((o) => (
          <li key={o.id} className="flex min-w-0 flex-col items-stretch justify-between gap-4 rounded-[22px] bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:flex-row sm:flex-wrap sm:items-center sm:rounded-[28px] sm:p-5">
            <div className="min-w-0 flex-1">
              <p className="break-all font-display text-sm font-bold sm:text-base">{o.orderNumber}</p>
              <p className="text-sm text-ink/70">{naira(o.total)}</p>
              <p className="mt-2 text-sm font-semibold text-lagoon">{estimatedDelivery(o.createdAt)}</p>
              {o.shippingAddress && (
                <p className="mt-1 break-words text-sm text-ink/70">Deliver to {o.shippingAddress.recipientName}, {o.shippingAddress.streetAddress}, {o.shippingAddress.city}, {o.shippingAddress.state}</p>
              )}
              {!!o.items?.length && (
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {o.items.map((item, index) => (
                    <li key={`${item.productName ?? item.name ?? "item"}-${index}`} className="flex items-center gap-3 rounded-2xl bg-mist/70 p-3">
                      {item.image ? (
                        <img src={productImageUrl(item.image)} alt="" className="h-14 w-14 rounded-xl object-cover" />
                      ) : (
                        <div aria-hidden="true" className="h-14 w-14 rounded-xl bg-lagoon/10" />
                      )}
                      <span className="text-sm font-medium">{item.productName ?? item.name ?? "Product"} × {item.quantity}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <span className="rounded-full bg-mist px-3 py-1 text-sm font-semibold">{o.status}</span>
              <span className={`rounded-full px-3 py-1 text-sm font-semibold ${isPaid(o) ? "bg-lagoon/10 text-lagoon" : "bg-danfo/30 text-ink"}`}>
                {o.status.toLowerCase() === "cancelled" ? "Cancelled" : isPaid(o) ? "Paid in full" : o.paymentStatus.toLowerCase() === "partial" ? "First installment paid" : o.paymentMethod === "PAY_ON_DELIVERY" ? "Pay on delivery" : "Awaiting payment"}
              </span>
              {o.isPreOrder && (
                <p className="w-full text-sm text-ink/70">
                  {o.paymentStatus.toLowerCase() === "partial"
                    ? `Paid so far: ${naira(o.amountPaid ?? 0)} · ${naira(o.deliveryBalance ?? 0)} due on delivery`
                    : `${naira(o.upfrontAmount ?? o.total)} due now · ${naira(o.deliveryBalance ?? 0)} due on delivery`}
                </p>
              )}
              {!isPaid(o) && ["pending", "failed"].includes(o.paymentStatus.toLowerCase()) && o.status.toLowerCase() !== "cancelled" && o.paymentMethod !== "PAY_ON_DELIVERY" && (
                <button onClick={() => pay(o.id)} disabled={paying === o.id} className="min-h-11 rounded-full bg-danfo px-5 py-2 font-semibold text-ink hover:bg-danfo-600 disabled:opacity-60">
                  {paying === o.id ? "Opening…" : o.isPreOrder ? "Pay first installment" : "Pay now"}
                </button>
              )}
              {canCancelOrder(o) && (
                <button
                  onClick={() => setPendingCancel(o)}
                  disabled={cancelling === o.id}
                  className="min-h-11 rounded-full border border-zobo/30 px-5 py-2 font-semibold text-zobo-700 hover:bg-zobo/10 disabled:opacity-60"
                >
                  {cancelling === o.id ? "Cancelling…" : "Cancel order"}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {pendingCancel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-2xl rounded-[30px] bg-[#f3efee] p-6 shadow-[0_24px_80px_rgba(27,20,18,0.18)] ring-1 ring-[#b36d4d]/20 sm:p-8">
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-ink/45">Confirm cancellation</p>
              <button
                type="button"
                aria-label="Close confirmation"
                onClick={() => setPendingCancel(null)}
                className="grid size-9 place-items-center rounded-full text-lg text-ink/50 transition hover:bg-ink/5 hover:text-ink"
              >
                ×
              </button>
            </div>

            <h2 className="mt-6 text-3xl font-bold tracking-[-0.04em] text-ink sm:text-4xl">
              Cancel order <span className="text-ink/80">{pendingCancel.orderNumber}</span>?
            </h2>

            <p className="mt-3 text-sm text-ink/60 sm:text-base">
              Orders can only be cancelled within 24 hours of being placed.
              This action can’t be undone. The order will be marked as cancelled
              and payment will be released.
            </p>

            <div className="mt-8 flex flex-col-reverse justify-end gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => setPendingCancel(null)}
                className="min-h-12 rounded-full border border-[#c5a29a] bg-[#f8f1ee] px-6 py-3 text-base font-semibold text-ink transition hover:bg-[#f2e6e2]"
              >
                Keep order
              </button>
              <button
                type="button"
                onClick={() => void cancel(pendingCancel)}
                disabled={cancelling === pendingCancel.id}
                className="min-h-12 rounded-full bg-[#6b4034] px-6 py-3 text-base font-semibold text-white shadow-[0_12px_24px_rgba(107,64,52,0.2)] transition hover:bg-[#563427] disabled:opacity-60"
              >
                {cancelling === pendingCancel.id ? "Cancelling…" : "Cancel order"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

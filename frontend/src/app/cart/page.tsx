"use client";

import Link from "next/link";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useCart } from "@/lib/cart";
import { productImageUrl } from "@/lib/data";
import { naira } from "@/lib/format";
import { estimate } from "@/lib/totals";
import { useEffect } from "react";
import { cartReminderAttribution } from "@/lib/analytics";

export default function CartPage() {
  const { items, subtotal, setQty, remove } = useCart();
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

  useEffect(() => {
    const reminderId = new URLSearchParams(window.location.search).get("reminder");
    if (reminderId && /^[a-zA-Z0-9_-]{8,80}$/.test(reminderId)) {
      cartReminderAttribution.save(reminderId);
    }
  }, []);

  if (items.length === 0) {
    return (
      <main className="container-shell py-10 sm:py-16">
        <div className="rounded-panel bg-mist p-6 text-center sm:p-12">
          <h1 className="font-display text-2xl font-bold sm:text-3xl">
            Your cart is empty
          </h1>
          <p className="mt-3 text-ink/70">
            Add something and it will wait for you here.
          </p>
          <Link
            href="/products"
            className="mt-6 inline-flex min-h-12 items-center justify-center rounded-full bg-danfo px-6 py-3 font-semibold text-ink hover:bg-danfo-600"
          >
            Start shopping
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="container-shell py-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">
          Your cart
        </h1>
        <p className="text-sm text-ink/60">
          {items.length} {items.length === 1 ? "item" : "items"}
        </p>
      </div>
      <div className="mt-5 grid gap-6 sm:mt-8 sm:gap-10 lg:grid-cols-[1.3fr_0.7fr]">
        <ul className="divide-y divide-lagoon/15">
          {items.map((i) => (
            <li key={i.id} className="flex min-w-0 gap-3 py-4 sm:gap-5 sm:py-5">
              <Link
                href={`/products/${i.slug}`}
                className="size-16 shrink-0 overflow-hidden rounded-xl bg-mist sm:size-24 sm:rounded-2xl"
              >
                <img
                  src={productImageUrl(i.image)}
                  alt={i.name}
                  className="size-full object-cover"
                />
              </Link>
              <div className="flex min-h-16 min-w-0 flex-1 flex-col justify-between gap-3 sm:min-h-24">
                <div className="flex min-w-0 flex-col justify-between gap-1 sm:flex-row sm:gap-4">
                  <div className="min-w-0">
                    <Link
                      href={`/products/${i.slug}`}
                      className="break-words text-sm font-semibold hover:text-lagoon sm:text-base"
                    >
                      {i.name}
                    </Link>
                    {i.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-ink/65 sm:text-sm">
                        {i.description}
                      </p>
                    )}
                    {i.isPreOrder && (
                      <p className="mt-1 text-xs font-semibold text-lagoon">
                        Pre-Order
                      </p>
                    )}
                  </div>
                  <p className="shrink-0 text-sm font-bold sm:text-base">
                    {naira(i.unitPrice * i.quantity)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center rounded-full border border-lagoon/25 bg-white">
                    <button
                      aria-label={`Decrease quantity of ${i.name}`}
                      onClick={() => setQty(i.id, i.quantity - 1)}
                      disabled={i.quantity <= 1}
                      className="grid size-11 place-items-center rounded-full disabled:opacity-30"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span
                      className="w-8 text-center text-sm font-semibold"
                      aria-live="polite"
                    >
                      {i.quantity}
                    </span>
                    <button
                      aria-label={`Increase quantity of ${i.name}`}
                      onClick={() => setQty(i.id, i.quantity + 1)}
                      disabled={!(i.isPreOrder && i.stock <= 0) && i.quantity >= i.stock}
                      className="grid size-11 place-items-center rounded-full disabled:opacity-30"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    onClick={() => remove(i.id)}
                    className="flex min-h-11 items-center gap-1 rounded-full px-2 text-xs text-zobo hover:bg-zobo/5 hover:underline sm:text-sm"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden /> Remove
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <aside className="gradient-poster h-fit rounded-[28px] p-1.5 sm:rounded-[32px] sm:p-2 lg:sticky lg:top-28">
          <div className="glass rounded-[22px] p-4 sm:rounded-[26px] sm:p-6">
            <h2 className="font-display text-xl font-bold">Order summary</h2>
            <dl className="mt-5 space-y-3 text-white/90">
              <div className="flex items-baseline justify-between gap-4">
                <dt>Subtotal</dt>
                <dd className="shrink-0 text-right font-semibold">
                  {naira(subtotal)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt>Delivery</dt>
                <dd className="shrink-0 text-right font-semibold">
                  {naira(t.shipping)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt>Tax</dt>
                <dd className="shrink-0 text-right font-semibold">
                  {naira(t.tax)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-t border-white/30 pt-3 text-lg font-bold text-white">
                <dt>Total</dt>
                <dd className="shrink-0 text-right">{naira(t.total)}</dd>
              </div>
            </dl>
            {isPreOrder && (
              <div className="mt-4 rounded-2xl border border-white/25 bg-white/10 p-4 text-sm text-white">
                <p className="font-semibold">50/50 pre-order installment plan</p>
                <p className="mt-1 text-white/80">
                  {naira(amountDueNow)} due at checkout · {naira(deliveryBalance)} due on delivery
                </p>
                <p className="mt-1 text-xs text-white/70">
                  Regular items, delivery, and tax are paid at checkout.
                </p>
              </div>
            )}
            <Link
              href="/checkout"
              className="mt-6 flex min-h-12 w-full items-center justify-center rounded-full bg-danfo px-4 py-3 text-center font-semibold text-ink transition hover:bg-danfo-600"
            >
              Checkout
            </Link>
          </div>
        </aside>
      </div>
    </main>
  );
}

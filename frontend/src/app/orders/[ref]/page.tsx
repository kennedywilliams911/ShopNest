"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { API, useAuth } from "@/lib/auth";
import { useLoading } from "@/components/global-loader";
import { naira } from "@/lib/format";

type State = { kind: "checking" } | { kind: "paid"; orderNumber: string } | { kind: "partial"; orderNumber: string; balanceDue: number } | { kind: "unpaid"; orderNumber: string } | { kind: "error"; message: string };

/** Paystack sends the customer back here. The result is confirmed server-side. */
export default function PaymentReturnPage() {
  const { user } = useAuth();
  const { withLoading } = useLoading();
  const ref = decodeURIComponent(String(useParams().ref));
  const [state, setState] = useState<State>({ kind: "checking" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void withLoading(async () => {
      setState({ kind: "checking" });
      try {
        const res = await fetch(`${API}/api/payments/verify/${encodeURIComponent(ref)}`);
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok) {
          setState({ kind: "error", message: data?.error ?? "Couldn’t confirm your payment." });
          return;
        }
        setState(data.paid
          ? data.partial
            ? { kind: "partial", orderNumber: data.orderNumber, balanceDue: Number(data.balanceDue ?? 0) }
            : { kind: "paid", orderNumber: data.orderNumber }
          : { kind: "unpaid", orderNumber: data.orderNumber });
      } catch (cause) {
        if (active) {
          setState({
            kind: "error",
            message: cause instanceof Error ? cause.message : "Couldn’t confirm your payment.",
          });
        }
      }
    });

    return () => {
      active = false;
    };
  }, [ref, attempt, withLoading]);

  return (
    <main className="container-shell grid min-h-[60vh] place-items-center pt-10">
      <div className="w-full max-w-md rounded-[28px] bg-mist p-6 text-center sm:rounded-[36px] sm:p-10" aria-live="polite">
        {state.kind === "checking" && <p className="font-display text-xl font-bold">Confirming your payment…</p>}
        {state.kind === "paid" && (
          <>
            <h1 className="font-display text-3xl font-bold text-lagoon">Payment received</h1>
            <p className="mt-3">Thank you. Order <strong>{state.orderNumber}</strong> is confirmed.</p>
            <Link href={user ? "/orders" : "/login?next=/orders"} className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-danfo px-6 py-3 font-semibold text-ink hover:bg-danfo-600 sm:w-auto">{user ? "View my orders" : "Sign in to view orders"}</Link>
          </>
        )}
        {state.kind === "partial" && (
          <>
            <h1 className="font-display text-3xl font-bold text-lagoon">First installment received</h1>
            <p className="mt-3">Order <strong>{state.orderNumber}</strong> is confirmed. The remaining {naira(state.balanceDue)} is due when your pre-order item is delivered.</p>
            <Link href={user ? "/orders" : "/login?next=/orders"} className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-danfo px-6 py-3 font-semibold text-ink hover:bg-danfo-600 sm:w-auto">{user ? "View my orders" : "Sign in to view orders"}</Link>
          </>
        )}
        {state.kind === "unpaid" && (
          <>
            <h1 className="font-display text-2xl font-bold">We haven’t received payment yet</h1>
            <p className="mt-3 text-ink/80">If you just paid, it can take a moment. Check again, or retry from your orders.</p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <button onClick={() => setAttempt((n) => n + 1)} className="min-h-12 w-full rounded-full bg-danfo px-5 py-3 font-semibold text-ink sm:w-auto">Check again</button>
              <Link href={user ? "/orders" : "/login?next=/orders"} className="inline-flex min-h-12 w-full items-center justify-center rounded-full border border-lagoon/30 px-5 py-3 font-semibold text-lagoon sm:w-auto">{user ? "My orders" : "Sign in"}</Link>
            </div>
          </>
        )}
        {state.kind === "error" && (
          <>
            <h1 className="font-display text-2xl font-bold">Something went wrong</h1>
            <p role="alert" className="mt-3 text-zobo-700">{state.message}</p>
            <button onClick={() => setAttempt((n) => n + 1)} className="mt-6 min-h-12 w-full rounded-full bg-danfo px-5 py-3 font-semibold text-ink sm:w-auto">Try again</button>
          </>
        )}
      </div>
    </main>
  );
}

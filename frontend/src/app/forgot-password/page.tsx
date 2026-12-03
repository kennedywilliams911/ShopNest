"use client";

import Link from "next/link";
import { useState } from "react";
import { requestPasswordReset } from "@/lib/auth";
import { useLoading } from "@/components/global-loader";

export default function ForgotPasswordPage() {
  const { withLoading } = useLoading();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await withLoading(async () => {
        await requestPasswordReset(email);
        setSent(true);
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not request a password reset.");
    } finally {
      setBusy(false);
    }
  }

  const field = "mt-1 min-h-12 w-full rounded-2xl border border-lagoon/20 bg-white px-4 py-3 focus:border-lagoon focus:outline-none";

  return (
    <main className="container-shell grid min-h-[65svh] place-items-center py-8 sm:min-h-[70svh] sm:py-12">
      <div className="gradient-poster w-full max-w-md rounded-[26px] p-1.5 sm:rounded-[36px] sm:p-2">
        <div className="glass-light rounded-[22px] p-5 sm:rounded-[30px] sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-lagoon/70">ShopNest account</p>
          <h1 className="mt-2 font-display text-2xl font-bold text-lagoon sm:text-3xl">Forgot password?</h1>
          {sent ? (
            <>
              <p role="status" className="mt-3 text-sm text-ink/70">
                If an account exists for that email, password reset instructions will be sent. The link expires in one hour.
              </p>
              <Link href="/login" className="mt-6 inline-block min-h-11 font-medium text-lagoon underline-offset-4 hover:underline">
                Back to sign in
              </Link>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm text-ink/65">Enter the email address for your account and we’ll send you a reset link.</p>
              <form onSubmit={submit} className="mt-6 space-y-4">
                <label className="block text-sm font-semibold">
                  Email
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className={field}
                  />
                </label>
                {error && <p role="alert" className="rounded-xl bg-zobo/10 px-4 py-2 text-sm font-medium text-zobo-700">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-12 w-full rounded-full bg-danfo px-5 py-3 font-semibold text-ink transition hover:bg-danfo-600 disabled:opacity-60"
                >
                  {busy ? "Sending…" : "Send reset link"}
                </button>
              </form>
              <Link href="/login" className="mt-5 inline-block min-h-11 text-sm font-medium text-lagoon underline-offset-4 hover:underline">
                Back to sign in
              </Link>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

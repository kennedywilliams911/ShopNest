"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { resetPassword } from "@/lib/auth";
import { useLoading } from "@/components/global-loader";

function ResetPasswordForm() {
  const { withLoading } = useLoading();
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmationVisible, setConfirmationVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await withLoading(async () => {
        await resetPassword(token, password);
        setComplete(true);
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not reset your password.");
    } finally {
      setBusy(false);
    }
  }

  const field = "min-h-12 w-full rounded-2xl border border-lagoon/20 bg-white px-4 py-3 pr-14 focus:border-lagoon focus:outline-none";

  return (
    <main className="container-shell grid min-h-[65svh] place-items-center py-8 sm:min-h-[70svh] sm:py-12">
      <div className="gradient-poster w-full max-w-md rounded-[26px] p-1.5 sm:rounded-[36px] sm:p-2">
        <div className="glass-light rounded-[22px] p-5 sm:rounded-[30px] sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-lagoon/70">ShopNest account</p>
          <h1 className="mt-2 font-display text-2xl font-bold text-lagoon sm:text-3xl">Reset your password</h1>
          {complete ? (
            <>
              <p role="status" className="mt-3 text-sm text-ink/70">Your password has been reset. You can now sign in.</p>
              <Link href="/login" className="mt-6 inline-block min-h-11 font-medium text-lagoon underline-offset-4 hover:underline">
                Go to sign in
              </Link>
            </>
          ) : !token ? (
            <>
              <p role="alert" className="mt-3 text-sm text-zobo-700">This password reset link is invalid or has expired.</p>
              <Link href="/forgot-password" className="mt-6 inline-block min-h-11 font-medium text-lagoon underline-offset-4 hover:underline">
                Request another link
              </Link>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm text-ink/65">Choose a new password between 12 and 128 characters.</p>
              <form onSubmit={submit} className="mt-6 space-y-4">
                <div className="block text-sm font-semibold">
                  <label htmlFor="reset-password">New password</label>
                  <span className="relative mt-1 block">
                    <input
                      id="reset-password"
                      type={passwordVisible ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className={field}
                    />
                    <button
                      type="button"
                      aria-label={passwordVisible ? "Hide new password" : "Show new password"}
                      aria-pressed={passwordVisible}
                      onClick={() => setPasswordVisible(!passwordVisible)}
                      className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-2xl text-ink/60 hover:text-lagoon focus-visible:outline focus-visible:outline-2 focus-visible:outline-lagoon"
                    >
                      {passwordVisible ? <EyeOff aria-hidden="true" size={20} /> : <Eye aria-hidden="true" size={20} />}
                    </button>
                  </span>
                </div>
                <div className="block text-sm font-semibold">
                  <label htmlFor="reset-password-confirm">Confirm new password</label>
                  <span className="relative mt-1 block">
                    <input
                      id="reset-password-confirm"
                      type={confirmationVisible ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                      value={confirmation}
                      onChange={(event) => setConfirmation(event.target.value)}
                      className={field}
                    />
                    <button
                      type="button"
                      aria-label={confirmationVisible ? "Hide confirmation password" : "Show confirmation password"}
                      aria-pressed={confirmationVisible}
                      onClick={() => setConfirmationVisible(!confirmationVisible)}
                      className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-2xl text-ink/60 hover:text-lagoon focus-visible:outline focus-visible:outline-2 focus-visible:outline-lagoon"
                    >
                      {confirmationVisible ? <EyeOff aria-hidden="true" size={20} /> : <Eye aria-hidden="true" size={20} />}
                    </button>
                  </span>
                </div>
                {error && <p role="alert" className="rounded-xl bg-zobo/10 px-4 py-2 text-sm font-medium text-zobo-700">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-12 w-full rounded-full bg-danfo px-5 py-3 font-semibold text-ink transition hover:bg-danfo-600 disabled:opacity-60"
                >
                  {busy ? "Updating…" : "Reset password"}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

export default function ResetPasswordPage() {
  return <Suspense><ResetPasswordForm /></Suspense>;
}

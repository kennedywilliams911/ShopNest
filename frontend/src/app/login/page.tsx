"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useLoading } from "@/components/global-loader";

function LoginForm() {
  const { signIn, signUp } = useAuth();
  const { withLoading } = useLoading();
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const dest =
    next && next.startsWith("/") && !next.startsWith("//") ? next : null;

  const [mode, setMode] = useState<"in" | "up">("in");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email"));
    const password = String(f.get("password"));
    setBusy(true);
    setError("");
    try {
      await withLoading(async () => {
        const signedInUser =
          mode === "up"
            ? await signUp(
                String(f.get("name")),
                email,
                password,
                f.get("marketingOptIn") === "on",
              )
            : await signIn(email, password);
        const defaultDestination =
          signedInUser.role === "super_admin"
            ? "/admin"
            : signedInUser.role === "store_admin"
              ? "/seller"
              : "/";
        router.replace(dest ?? defaultDestination);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const field =
    "mt-1 min-h-12 w-full rounded-2xl border border-lagoon/20 bg-white px-4 py-3 focus:border-lagoon focus:outline-none";

  return (
    <main className="container-shell grid min-h-[65svh] place-items-center py-8 sm:min-h-[70svh] sm:py-12">
      <div className="gradient-poster w-full max-w-md rounded-[26px] p-1.5 sm:rounded-[36px] sm:p-2">
        <div className="glass-light rounded-[22px] p-5 sm:rounded-[30px] sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-lagoon/70">
            ShopNest account
          </p>
          <h1 className="mt-2 font-display text-2xl font-bold text-lagoon sm:text-3xl">
            {mode === "in" ? "Sign in" : "Create your account"}
          </h1>
          <p className="mt-2 text-sm text-ink/65">
            {mode === "in"
              ? "Welcome back. Sign in to continue shopping."
              : "Create an account to manage your orders and checkout."}
          </p>
          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === "up" && (
              <label className="block text-sm font-semibold">
                Full name
                <input
                  name="name"
                  required
                  autoComplete="name"
                  className={field}
                />
              </label>
            )}
            {mode === "up" && (
              <label className="flex items-start gap-3 text-sm font-normal text-ink/75">
                <input
                  type="checkbox"
                  name="marketingOptIn"
                  className="mt-1 size-4 accent-lagoon"
                />
                <span>
                  I agree to receive one abandoned-cart reminder email after 24
                  hours. I can opt out in my profile.
                </span>
              </label>
            )}
            <label className="block text-sm font-semibold">
              Email
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                className={field}
              />
            </label>
            <div className="block text-sm font-semibold">
              <label htmlFor="login-password">Password</label>
              <span className="relative mt-1 block">
                <input
                  id="login-password"
                  name="password"
                  type={passwordVisible ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete={
                    mode === "in" ? "current-password" : "new-password"
                  }
                  className={`${field} pr-14`}
                />
                <button
                  type="button"
                  aria-label={
                    passwordVisible ? "Hide password" : "Show password"
                  }
                  aria-pressed={passwordVisible}
                  onClick={() => setPasswordVisible(!passwordVisible)}
                  className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-2xl text-ink/60 hover:text-lagoon focus-visible:outline focus-visible:outline-2 focus-visible:outline-lagoon"
                >
                  {passwordVisible ? (
                    <EyeOff aria-hidden="true" size={20} />
                  ) : (
                    <Eye aria-hidden="true" size={20} />
                  )}
                </button>
              </span>
            </div>
            {mode === "in" && (
              <div className="-mt-2 text-right">
                <Link
                  href="/forgot-password"
                  className="text-sm font-medium text-lagoon underline-offset-4 hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
            )}
            {error && (
              <p
                role="alert"
                className="rounded-xl bg-zobo/10 px-4 py-2 text-sm font-medium text-zobo-700"
              >
                {error}
              </p>
            )}
            <button
              disabled={busy}
              className="w-full rounded-full bg-danfo px-5 py-3 font-semibold text-ink transition hover:bg-danfo-600 disabled:opacity-60"
            >
              {busy
                ? "Please wait…"
                : mode === "in"
                  ? "Sign in"
                  : "Create account"}
            </button>
          </form>
          <button
            type="button"
            onClick={() => {
              setMode(mode === "in" ? "up" : "in");
              setError("");
            }}
            className="mt-5 min-h-11 text-left text-sm font-medium text-lagoon underline-offset-4 hover:underline"
          >
            {mode === "in"
              ? "New here? Create an account"
              : "Already have an account? Sign in"}
          </button>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

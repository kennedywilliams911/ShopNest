"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Eye, EyeOff } from "lucide-react";
import { AddressFields } from "@/components/address-fields";
import { useLoading } from "@/components/global-loader";
import { useAuth, type User } from "@/lib/auth";
import { clearAddress, emptyAddress, saveAddress, type AddressErrors, type AddressForm } from "@/lib/address";
import { productImageUrl } from "@/lib/data";
import { useCart } from "@/lib/cart";
import { analyticsConsent } from "@/lib/analytics";

type ProfileData = {
  user: User;
  address: Partial<AddressForm> | null;
};

export default function ProfilePage() {
  const { user, ready, authFetch, updateUser, signOut } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const { clear: clearCart } = useCart();
  const { withLoading } = useLoading();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState<AddressForm>(emptyAddress());
  const [addressErrors, setAddressErrors] = useState<AddressErrors>({});
  const [profileErrors, setProfileErrors] = useState<{ name?: string; email?: string }>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [marketingOptInBusy, setMarketingOptInBusy] = useState(false);
  const [analyticsAllowed, setAnalyticsAllowed] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [visiblePasswords, setVisiblePasswords] = useState({
    current: false,
    new: false,
    confirm: false,
    delete: false,
  });
  const [deleteForm, setDeleteForm] = useState({ password: "", confirmation: "" });
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);

  function togglePasswordVisibility(field: keyof typeof visiblePasswords) {
    setVisiblePasswords((current) => ({ ...current, [field]: !current[field] }));
  }

  useEffect(() => {
    setAnalyticsAllowed(analyticsConsent.read() === "granted");
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace("/login?next=/profile");
      return;
    }

    let active = true;
    void (async () => {
      try {
        const response = await authFetch("/api/profile");
        const data = await response.json().catch(() => ({}));
        if (!active) return;
        if (!response.ok) {
          setError(data?.error ?? "Could not load your profile.");
          setLoading(false);
          return;
        }
        const profile = data as ProfileData;
        setName(profile.user.name);
        setEmail(profile.user.email);
        setAvatarUrl(profile.user.avatarUrl ?? null);
        setMarketingOptIn(Boolean(profile.user.marketingOptIn));
        const saved = { ...emptyAddress(profile.user.name), ...(profile.address ?? {}) };
        setAddress(saved);
        saveAddress(saved);
        setLoading(false);
      } catch (cause) {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Could not load your profile.");
        setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [ready, user, router, authFetch]);

  function updateAnalyticsConsent(granted: boolean) {
    analyticsConsent.save(granted);
    setAnalyticsAllowed(granted);
    setSuccess(granted ? "Anonymous analytics enabled." : "Anonymous analytics disabled.");
  }

  async function updateMarketingOptIn(nextValue: boolean) {
    const previousValue = marketingOptIn;
    setMarketingOptIn(nextValue);
    setMarketingOptInBusy(true);
    setError("");
    setSuccess("");
    try {
      const response = await authFetch("/api/profile/marketing-opt-in", {
        method: "PATCH",
        body: JSON.stringify({ marketingOptIn: nextValue }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error ?? "Could not update reminder preferences.");
      setMarketingOptIn(Boolean(data.marketingOptIn));
      setSuccess("Your cart reminder preference has been updated.");
    } catch (cause) {
      setMarketingOptIn(previousValue);
      setError(cause instanceof Error ? cause.message : "Could not update reminder preferences.");
    } finally {
      setMarketingOptInBusy(false);
    }
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    setProfileErrors({});
    setAddressErrors({});

    try {
      await withLoading(async () => {
        const response = await authFetch("/api/profile", {
          method: "PUT",
          body: JSON.stringify({ name, email, address }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          setProfileErrors({
            name: data?.errors?.name,
            email: data?.errors?.email,
          });
          setAddressErrors(data?.errors ?? {});
          throw new Error(data?.error ?? "Could not save your profile.");
        }

        const profile = data as ProfileData;
        updateUser(profile.user);
        const saved = { ...emptyAddress(profile.user.name), ...(profile.address ?? {}) };
        setName(profile.user.name);
        setEmail(profile.user.email);
        setAddress(saved);
        saveAddress(saved);
        setSuccess("Your profile has been saved.");
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadAvatar(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG, or WebP image.");
      return;
    }

    setAvatarBusy(true);
    setError("");
    setSuccess("");
    try {
      await withLoading(async () => {
        const image = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read that image."));
          reader.onerror = () => reject(new Error("Could not read that image."));
          reader.readAsDataURL(file);
        });
        const response = await authFetch("/api/profile/avatar", {
          method: "POST",
          body: JSON.stringify({ image }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.error ?? "Could not upload your profile picture.");
        setAvatarUrl(data.avatarUrl);
        if (user) updateUser({ ...user, avatarUrl: data.avatarUrl });
        setSuccess("Your profile picture has been updated.");
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not upload your profile picture.");
    } finally {
      setAvatarBusy(false);
    }
  }

  async function removeAvatar() {
    setAvatarBusy(true);
    setError("");
    setSuccess("");
    try {
      await withLoading(async () => {
        const response = await authFetch("/api/profile/avatar", { method: "DELETE" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.error ?? "Could not remove your profile picture.");
        setAvatarUrl(null);
        if (user) updateUser({ ...user, avatarUrl: null });
        setSuccess("Your profile picture has been removed.");
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove your profile picture.");
    } finally {
      setAvatarBusy(false);
    }
  }

  async function changePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError("");
    setPasswordMessage("");
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError("The new passwords do not match.");
      return;
    }
    setPasswordBusy(true);
    try {
      await withLoading(async () => {
        const response = await authFetch("/api/profile/password", {
          method: "POST",
          body: JSON.stringify({
            currentPassword: passwordForm.currentPassword,
            newPassword: passwordForm.newPassword,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.error ?? "Could not update your password.");
        setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
        setPasswordMessage("Your password has been changed.");
      });
    } catch (cause) {
      setPasswordError(cause instanceof Error ? cause.message : "Could not update your password.");
    } finally {
      setPasswordBusy(false);
    }
  }

  async function deleteAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeleteError("");
    if (deleteForm.confirmation !== "DELETE") {
      setDeleteError('Type "DELETE" to confirm account deletion.');
      return;
    }
    if (!window.confirm("Delete your account? Your profile will be anonymized and your order history will be retained.")) return;

    setDeleting(true);
    try {
      await withLoading(async () => {
        const response = await authFetch("/api/profile", {
          method: "DELETE",
          body: JSON.stringify({ password: deleteForm.password }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.error ?? "Could not delete your account.");
        clearAddress();
        clearCart();
        signOut();
        router.replace("/");
      });
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : "Could not delete your account.");
    } finally {
      setDeleting(false);
    }
  }

  if (!ready || loading) {
    return <main className="container-shell pt-12"><p className="text-ink/70">Loading your profile…</p></main>;
  }

  return (
    <main className="container-shell max-w-4xl pt-10">
      <h1 className="font-display text-2xl font-bold sm:text-3xl">Your profile</h1>
      <p className="mt-2 text-ink/70">
        {isSuperAdmin
          ? "Manage your account details."
          : "Save your contact details and delivery address for your next order."}
      </p>
      {error && <p role="alert" className="mt-5 rounded-xl bg-zobo/10 px-4 py-3 font-medium text-zobo-700">{error}</p>}
      {success && <p role="status" className="mt-5 rounded-xl bg-lagoon/10 px-4 py-3 font-medium text-lagoon">{success}</p>}

      <section aria-labelledby="profile-picture-heading" className="mt-6 flex flex-wrap items-center gap-4 rounded-[22px] bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:mt-8 sm:gap-5 sm:rounded-[28px] sm:p-8">
        <div className="flex size-20 items-center justify-center overflow-hidden rounded-full bg-lagoon/10 text-2xl font-bold text-lagoon sm:size-24">
          {avatarUrl
            ? <Image src={productImageUrl(avatarUrl)} alt="Your profile picture" width={96} height={96} unoptimized className="size-full object-cover" />
            : name.slice(0, 1).toUpperCase()}
        </div>
        <div>
          <h2 id="profile-picture-heading" className="font-display text-lg font-bold sm:text-xl">Profile picture</h2>
          <p className="mt-1 text-sm text-ink/70">Upload a JPEG, PNG, or WebP image (up to 20 MB).</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-danfo px-5 py-2.5 text-sm font-semibold text-ink hover:bg-danfo-600">
              {avatarBusy ? "Working…" : "Choose image"}
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={avatarBusy} onChange={uploadAvatar} className="sr-only" />
            </label>
            {avatarUrl && <button type="button" disabled={avatarBusy} onClick={removeAvatar} className="min-h-11 rounded-full border border-lagoon/20 px-5 py-2.5 text-sm font-semibold disabled:opacity-60">Remove picture</button>}
          </div>
        </div>
      </section>

      <form onSubmit={saveProfile} className="mt-6 space-y-6 rounded-[22px] bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:mt-8 sm:space-y-8 sm:rounded-[28px] sm:p-8">
        <section aria-labelledby="personal-details-heading">
          <h2 id="personal-details-heading" className="font-display text-lg font-bold sm:text-xl">Personal details</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Full name
              <input
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                aria-invalid={!!profileErrors.name}
                className={`mt-1 min-h-12 w-full rounded-2xl border bg-white px-4 py-3 focus:outline-none ${profileErrors.name ? "border-zobo" : "border-lagoon/20 focus:border-lagoon"}`}
              />
              {profileErrors.name && <span role="alert" className="mt-1 block text-sm text-zobo-700">{profileErrors.name}</span>}
            </label>
            <label className="block text-sm font-medium">
              Email address
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={!!profileErrors.email}
                className={`mt-1 min-h-12 w-full rounded-2xl border bg-white px-4 py-3 focus:outline-none ${profileErrors.email ? "border-zobo" : "border-lagoon/20 focus:border-lagoon"}`}
              />
              {profileErrors.email && <span role="alert" className="mt-1 block text-sm text-zobo-700">{profileErrors.email}</span>}
            </label>
          </div>
        </section>

        <section aria-labelledby="cart-reminders-heading" className="border-t border-lagoon/10 pt-5">
          <h2 id="cart-reminders-heading" className="font-display text-lg font-bold sm:text-xl">Cart reminder emails</h2>
          <label className="mt-3 flex items-start gap-3 text-sm text-ink/75">
            <input
              type="checkbox"
              checked={marketingOptIn}
              disabled={marketingOptInBusy}
              onChange={(event) => void updateMarketingOptIn(event.target.checked)}
              className="mt-1 size-4 accent-lagoon"
            />
            <span>Send me one reminder email when I leave items in my cart for 24 hours. You can change this preference at any time.</span>
          </label>
        </section>

        {!isSuperAdmin && (
          <section aria-labelledby="delivery-address-heading">
            <h2 id="delivery-address-heading" className="font-display text-lg font-bold sm:text-xl">Saved delivery address</h2>
            <div className="mt-5">
              <AddressFields
                value={address}
                errors={addressErrors}
                onChange={(next) => {
                  setAddress(next);
                  setAddressErrors({});
                }}
              />
            </div>
          </section>
        )}

        <button
          type="submit"
          disabled={saving}
          className="min-h-12 w-full rounded-full bg-danfo px-6 py-3 font-semibold text-ink transition hover:bg-danfo-600 disabled:opacity-60 sm:w-auto"
        >
          {saving ? "Saving…" : "Save profile"}
        </button>
      </form>

      <section aria-labelledby="analytics-preferences-heading" className="mt-6 rounded-[22px] bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:mt-8 sm:rounded-[28px] sm:p-8">
        <h2 id="analytics-preferences-heading" className="font-display text-lg font-bold sm:text-xl">Privacy preferences</h2>
        <p className="mt-1 text-sm text-ink/70">Anonymous, first-party usage analytics help us improve the shopping experience.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" aria-pressed={analyticsAllowed} onClick={() => updateAnalyticsConsent(true)} className={`min-h-11 rounded-full px-5 text-sm font-semibold ${analyticsAllowed ? "bg-lagoon text-white" : "border border-lagoon/20 text-lagoon"}`}>Allow analytics</button>
          <button type="button" aria-pressed={!analyticsAllowed} onClick={() => updateAnalyticsConsent(false)} className={`min-h-11 rounded-full px-5 text-sm font-semibold ${!analyticsAllowed ? "bg-mist text-ink" : "border border-lagoon/20 text-lagoon"}`}>Decline analytics</button>
        </div>
      </section>

      <form onSubmit={changePassword} className="mt-6 space-y-5 rounded-[22px] bg-white p-4 shadow-sm ring-1 ring-lagoon/10 sm:mt-8 sm:rounded-[28px] sm:p-8">
        <div>
          <h2 className="font-display text-lg font-bold sm:text-xl">Change password</h2>
          <p className="mt-1 text-sm text-ink/70">Choose a new password between 12 and 128 characters.</p>
        </div>
        {passwordError && <p role="alert" className="rounded-xl bg-zobo/10 px-4 py-3 text-sm font-medium text-zobo-700">{passwordError}</p>}
        {passwordMessage && <p role="status" className="rounded-xl bg-lagoon/10 px-4 py-3 text-sm font-medium text-lagoon">{passwordMessage}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="block text-sm font-medium sm:col-span-2">
            <label htmlFor="change-current-password">Current password</label>
            <span className="relative mt-1 block">
              <input id="change-current-password" type={visiblePasswords.current ? "text" : "password"} autoComplete="current-password" required value={passwordForm.currentPassword} onChange={(event) => setPasswordForm({ ...passwordForm, currentPassword: event.target.value })} className="min-h-12 w-full rounded-2xl border border-lagoon/20 px-4 py-3 pr-14 focus:border-lagoon focus:outline-none" />
              <button type="button" aria-label={visiblePasswords.current ? "Hide current password" : "Show current password"} aria-pressed={visiblePasswords.current} onClick={() => togglePasswordVisibility("current")} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-2xl text-ink/60 hover:text-lagoon focus-visible:outline focus-visible:outline-2 focus-visible:outline-lagoon">
                {visiblePasswords.current ? <EyeOff aria-hidden="true" size={20} /> : <Eye aria-hidden="true" size={20} />}
              </button>
            </span>
          </div>
          <div className="block text-sm font-medium">
            <label htmlFor="change-new-password">New password</label>
            <span className="relative mt-1 block">
              <input id="change-new-password" type={visiblePasswords.new ? "text" : "password"} autoComplete="new-password" minLength={12} maxLength={128} required value={passwordForm.newPassword} onChange={(event) => setPasswordForm({ ...passwordForm, newPassword: event.target.value })} className="min-h-12 w-full rounded-2xl border border-lagoon/20 px-4 py-3 pr-14 focus:border-lagoon focus:outline-none" />
              <button type="button" aria-label={visiblePasswords.new ? "Hide new password" : "Show new password"} aria-pressed={visiblePasswords.new} onClick={() => togglePasswordVisibility("new")} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-2xl text-ink/60 hover:text-lagoon focus-visible:outline focus-visible:outline-2 focus-visible:outline-lagoon">
                {visiblePasswords.new ? <EyeOff aria-hidden="true" size={20} /> : <Eye aria-hidden="true" size={20} />}
              </button>
            </span>
          </div>
          <div className="block text-sm font-medium">
            <label htmlFor="change-confirm-password">Confirm new password</label>
            <span className="relative mt-1 block">
              <input id="change-confirm-password" type={visiblePasswords.confirm ? "text" : "password"} autoComplete="new-password" minLength={12} maxLength={128} required value={passwordForm.confirmPassword} onChange={(event) => setPasswordForm({ ...passwordForm, confirmPassword: event.target.value })} className="min-h-12 w-full rounded-2xl border border-lagoon/20 px-4 py-3 pr-14 focus:border-lagoon focus:outline-none" />
              <button type="button" aria-label={visiblePasswords.confirm ? "Hide confirmation password" : "Show confirmation password"} aria-pressed={visiblePasswords.confirm} onClick={() => togglePasswordVisibility("confirm")} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-2xl text-ink/60 hover:text-lagoon focus-visible:outline focus-visible:outline-2 focus-visible:outline-lagoon">
                {visiblePasswords.confirm ? <EyeOff aria-hidden="true" size={20} /> : <Eye aria-hidden="true" size={20} />}
              </button>
            </span>
          </div>
        </div>
        <button type="submit" disabled={passwordBusy} className="min-h-12 w-full rounded-full bg-danfo px-6 py-3 font-semibold text-ink transition hover:bg-danfo-600 disabled:opacity-60 sm:w-auto">{passwordBusy ? "Updating…" : "Update password"}</button>
      </form>

      {!isSuperAdmin && user?.role !== "store_admin" && (
        <form onSubmit={deleteAccount} className="mt-6 space-y-5 rounded-[22px] border border-zobo/20 bg-white p-4 shadow-sm sm:mt-8 sm:rounded-[28px] sm:p-8">
          <div>
            <h2 className="font-display text-lg font-bold text-zobo-700 sm:text-xl">Delete account</h2>
            <p className="mt-1 text-sm text-ink/70">Your account details will be anonymized and access revoked. Your order history will be retained.</p>
          </div>
          {deleteError && <p role="alert" className="rounded-xl bg-zobo/10 px-4 py-3 text-sm font-medium text-zobo-700">{deleteError}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="block text-sm font-medium">
              <label htmlFor="delete-current-password">Current password</label>
              <span className="relative mt-1 block">
                <input id="delete-current-password" type={visiblePasswords.delete ? "text" : "password"} autoComplete="current-password" required value={deleteForm.password} onChange={(event) => setDeleteForm({ ...deleteForm, password: event.target.value })} className="w-full rounded-2xl border border-lagoon/20 px-4 py-3 pr-14 focus:border-lagoon focus:outline-none" />
                <button type="button" aria-label={visiblePasswords.delete ? "Hide current password" : "Show current password"} aria-pressed={visiblePasswords.delete} onClick={() => togglePasswordVisibility("delete")} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-2xl text-ink/60 hover:text-lagoon focus-visible:outline focus-visible:outline-2 focus-visible:outline-lagoon">
                  {visiblePasswords.delete ? <EyeOff aria-hidden="true" size={20} /> : <Eye aria-hidden="true" size={20} />}
                </button>
              </span>
            </div>
            <label className="block text-sm font-medium">
              Type DELETE to confirm
              <input required value={deleteForm.confirmation} onChange={(event) => setDeleteForm({ ...deleteForm, confirmation: event.target.value })} className="mt-1 w-full rounded-2xl border border-lagoon/20 px-4 py-3 focus:border-lagoon focus:outline-none" />
            </label>
          </div>
          <button type="submit" disabled={deleting || deleteForm.confirmation !== "DELETE"} className="rounded-full bg-zobo px-6 py-3 font-semibold text-white transition hover:bg-zobo-700 disabled:opacity-60">{deleting ? "Deleting…" : "Delete my account"}</button>
        </form>
      )}
    </main>
  );
}

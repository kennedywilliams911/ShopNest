"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Facebook,
  Instagram,
  Music2,
  Twitter,
  Youtube,
} from "lucide-react";
import { API, useAuth } from "@/lib/auth";
import { productImageUrl } from "@/lib/data";

type ContactDetails = {
  email: string;
  phone: string;
  facebookUrl: string;
  youtubeUrl: string;
  tiktokUrl: string;
  instagramUrl: string;
  twitterUrl: string;
};

const socialPlatforms = [
  { name: "Facebook", urlKey: "facebookUrl", Icon: Facebook },
  { name: "YouTube", urlKey: "youtubeUrl", Icon: Youtube },
  { name: "TikTok", urlKey: "tiktokUrl", Icon: Music2 },
  { name: "Instagram", urlKey: "instagramUrl", Icon: Instagram },
  { name: "Twitter / X", urlKey: "twitterUrl", Icon: Twitter },
] as const;

export function SiteFooter() {
  const { user, storeBranding, ready } = useAuth();
  const pathname = usePathname();
  const storeSlug = pathname.startsWith("/store/")
    ? pathname.split("/")[2] ?? ""
    : "";
  const [contact, setContact] = useState<ContactDetails | null>(null);
  const [contactError, setContactError] = useState("");

  useEffect(() => {
    let active = true;
    const query = storeSlug
      ? `?storeSlug=${encodeURIComponent(storeSlug)}`
      : "";
    const loadContact = () => {
      setContact(null);
      setContactError("");
      void fetch(`${API}/api/contact${query}`)
        .then(async (response) => {
          if (!response.ok) {
            throw new Error("Could not load contact details.");
          }
          const data = (await response.json()) as ContactDetails;
          if (
            typeof data.email !== "string" ||
            typeof data.phone !== "string" ||
            socialPlatforms.some(
              ({ urlKey }) => typeof data[urlKey] !== "string",
            )
          ) {
            throw new Error("Contact details are unavailable.");
          }
          if (active) setContact(data);
        })
        .catch((error: unknown) => {
          if (active) {
            setContactError(
              error instanceof Error
                ? error.message
                : "Could not load contact details.",
            );
          }
        });
    };
    loadContact();
    window.addEventListener("shopnest:contact-updated", loadContact);
    return () => {
      active = false;
      window.removeEventListener("shopnest:contact-updated", loadContact);
    };
  }, [pathname, storeSlug]);

  return (
    <footer className="gradient-poster relative mt-24 overflow-hidden text-left text-white">
      <div className="container-shell relative grid grid-cols-2 items-start gap-x-6 gap-y-8 py-10 text-left sm:gap-10 sm:py-14 lg:grid-cols-[1.15fr_1.55fr_1fr_1fr_1.15fr]">
        <div className="col-span-2 max-w-sm text-left sm:col-span-1">
          <Link
            href={storeBranding ? `/store/${storeBranding.slug}` : "/"}
            className="inline-flex max-w-full flex-col items-start gap-2 font-display text-base font-black leading-none tracking-tight hover:text-danfo sm:text-lg"
          >
            {storeBranding?.logoUrl && (
              <img
                src={productImageUrl(storeBranding.logoUrl)}
                alt=""
                className="size-[100px] shrink-0 rounded-full object-cover"
              />
            )}
            <span className="min-w-0">
              {storeBranding?.name ?? "ShopNest"}
            </span>
          </Link>
          <p className="mt-3 max-w-xs text-sm leading-6 text-white/85">
            {storeBranding?.description ||
              "Everyday shopping, built for Nigeria. Pay securely with Paystack."}
          </p>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <h3 className="text-sm font-bold uppercase tracking-wider">Shop</h3>
          <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-sm leading-6 text-white/85 sm:gap-x-6">
            <li>
              <Link
                href="/category/phones-and-tablets"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Phones and tablets
              </Link>
            </li>
            <li>
              <Link
                href="/category/groceries"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Groceries
              </Link>
            </li>
            <li>
              <Link
                href="/category/electronics"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Electronics
              </Link>
            </li>
            <li>
              <Link
                href="/category/cosmetics"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Cosmetics
              </Link>
            </li>
            <li>
              <Link
                href="/category/fashion"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Fashion
              </Link>
            </li>
            <li>
              <Link
                href="/category/drinks"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Drinks
              </Link>
            </li>
            <li>
              <Link
                href="/category/furniture"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Furniture
              </Link>
            </li>
            <li>
              <Link
                href="/category/vehicles"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Vehicles
              </Link>
            </li>
            <li>
              <Link
                href="/category/property"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Property
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider">Help</h3>
          <ul className="mt-4 space-y-2 text-sm leading-6 text-white/85">
            <li>
              <Link
                href="/orders"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Delivery and tracking
              </Link>
            </li>
            <li>
              <Link
                href="/orders"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Returns and cancellations
              </Link>
            </li>
            <li>
              <details>
                <summary className="inline-flex min-h-11 cursor-pointer list-none items-center transition-colors hover:text-danfo">
                  Contact
                </summary>
                <div className="max-w-56 rounded-xl bg-white/10 p-3 text-sm">
                  {contactError ? (
                    <p role="status">{contactError}</p>
                  ) : contact ? (
                    <div className="space-y-2">
                      {contact.phone && (
                        <a
                          href={`tel:${contact.phone}`}
                          className="block break-words hover:text-danfo"
                        >
                          {contact.phone}
                        </a>
                      )}
                      {contact.email && (
                        <a
                          href={`mailto:${contact.email}`}
                          className="block break-words hover:text-danfo"
                        >
                          {contact.email}
                        </a>
                      )}
                      {!contact.phone && !contact.email && (
                        <p>Contact details haven’t been added yet.</p>
                      )}
                    </div>
                  ) : (
                    <p role="status">Loading contact details…</p>
                  )}
                </div>
              </details>
            </li>
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider">
            Account
          </h3>
          <ul className="mt-4 space-y-2 text-sm leading-6 text-white/85">
            <li>
              <Link
                href="/cart"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Cart
              </Link>
            </li>
            <li>
              <Link
                href="/profile"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Profile
              </Link>
            </li>
            <li>
              <Link
                href="/orders"
                className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
              >
                Orders
              </Link>
            </li>
            {ready && user?.role === "store_admin" && (
              <li>
                <Link
                  href="/seller"
                  className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
                >
                  My store dashboard
                </Link>
              </li>
            )}
            {ready &&
              user?.role === "super_admin" && (
                <li>
                  <Link
                    href="/admin"
                    className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
                  >
                    Platform admin
                  </Link>
                </li>
              )}
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider">
            Join us
          </h3>
          {ready && user?.role === "super_admin" && (
            <ul className="mt-4 space-y-2 text-sm leading-6 text-white/85">
              <li>
                <Link
                  href="/admin"
                  className="inline-flex min-h-11 items-center transition-colors hover:text-danfo"
                >
                  Seller dashboard
                </Link>
              </li>
            </ul>
          )}
          {contact &&
            socialPlatforms.some(({ urlKey }) => contact[urlKey]) && (
              <>
                <h3 className="mt-5 text-sm font-bold uppercase tracking-wider">
                  Follow us
                </h3>
                <ul
                  aria-label="Social media"
                  className="mt-3 flex flex-wrap gap-2 text-xs text-white/85"
                >
                  {socialPlatforms.map(({ name, urlKey, Icon }) => {
                    const profileUrl = contact[urlKey];
                    return profileUrl ? (
                      <li key={name}>
                        <a
                          href={profileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Visit our ${name} profile`}
                          className="grid size-10 place-items-center rounded-full border border-white/25 transition duration-200 hover:scale-110 hover:border-danfo hover:bg-white/10 hover:text-danfo"
                        >
                          <span className="sr-only">{name}</span>
                          <Icon aria-hidden="true" className="size-4" />
                        </a>
                      </li>
                    ) : null;
                  })}
                </ul>
              </>
            )}
        </div>
      </div>
      <div className="relative border-t border-white/20 py-4 text-center text-xs leading-5 tracking-wide text-white/70">
        © {new Date().getFullYear()}{" "}
        {storeBranding?.name ?? "ShopNest Nigeria"}
      </div>
    </footer>
  );
}

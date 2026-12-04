"use client";

import Link from "next/link";
import { Heart, Menu, Search, ShoppingBag, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useCart } from "@/lib/cart";
import { useWishlist } from "@/lib/wishlist";
import { API, useAuth } from "@/lib/auth";
import {
  fallbackCategories,
  productImageUrl,
  type StoreCategory,
} from "@/lib/data";

export function SiteHeader() {
  const { count } = useCart();
  const { count: wishlistCount } = useWishlist();
  const { user, storeBranding, ready, signOut } = useAuth();
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [categories, setCategories] = useState<StoreCategory[]>(fallbackCategories);
  const isHome = pathname === "/";
  const brandHref = storeBranding
    ? `/store/${storeBranding.slug}`
    : "/";

  useEffect(() => {
    const updateScrolled = () => setScrolled(window.scrollY > 12);
    updateScrolled();
    window.addEventListener("scroll", updateScrolled, { passive: true });
    return () => window.removeEventListener("scroll", updateScrolled);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    let active = true;

    const loadCategories = async () => {
      try {
        const response = await fetch(`${API}/api/categories`, {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error(`Request failed: ${response.status}`);
        }

        const payload = (await response.json()) as {
          categories?: StoreCategory[];
        };
        if (!Array.isArray(payload.categories)) {
          throw new Error("The category response was invalid.");
        }
        if (active) setCategories(payload.categories);
      } catch (error) {
        console.error("Failed to load categories for site navigation.", error);
        if (active) setCategories(fallbackCategories);
      }
    };

    void loadCategories();
    return () => {
      active = false;
    };
  }, []);

  const lightText = isHome && !scrolled;
  const navItemClass = `inline-flex min-h-11 min-w-0 items-center whitespace-nowrap rounded-full px-2.5 py-2 text-[0.76rem] font-medium transition-colors sm:px-3 sm:text-sm ${
    lightText ? "hover:bg-white/15" : "hover:bg-lagoon/10"
  }`;
  const mobileNavItemClass = `flex min-h-11 min-w-0 items-center rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
    lightText
      ? "text-white hover:bg-white/15"
      : "text-ink hover:bg-lagoon/10"
  }`;

  return (
    <header
      className={`${isHome ? "fixed inset-x-0" : "sticky"} top-2 z-50 px-2 sm:top-3 sm:px-6`}
    >
      <div
        className={`${scrolled ? "glass-light shadow-lg shadow-lagoon-900/10" : "bg-transparent"} mx-auto flex max-w-7xl flex-wrap items-center gap-2 rounded-[24px] px-3 py-2.5 transition-colors sm:gap-3 sm:px-4 lg:rounded-[24px]`}
      >
        <Link
          href={brandHref}
          aria-label={storeBranding?.name ?? "ShopNest"}
          className={`flex min-w-0 max-w-[65%] shrink items-center gap-2 font-display text-lg font-black tracking-tight sm:text-xl lg:max-w-none lg:shrink-0 ${lightText ? "text-white" : "text-lagoon"}`}
        >
          {storeBranding?.logoUrl && (
            <img
              src={productImageUrl(storeBranding.logoUrl)}
              alt=""
              className="h-8 w-8 rounded-full object-cover"
            />
          )}
          <span className="max-w-[8rem] truncate sm:max-w-[14rem]">
            {storeBranding?.name ?? "ShopNest"}
          </span>
        </Link>

        <div className="ml-auto flex shrink-0 items-center gap-1 lg:hidden">
          {user?.role !== "super_admin" && (
            <Link
              href="/wishlist"
              aria-label={`Wishlist, ${wishlistCount} items`}
              className="relative grid size-11 shrink-0 place-items-center rounded-full border border-lagoon/20 bg-white text-lagoon transition hover:bg-lagoon/5"
            >
              <Heart aria-hidden className="h-4 w-4" />
              {wishlistCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 grid min-h-5 min-w-5 place-items-center rounded-full bg-danfo px-1 text-[0.65rem] font-bold text-ink">
                  {wishlistCount}
                </span>
              )}
            </Link>
          )}
          {user?.role !== "super_admin" && (
            <Link
              href="/cart"
              aria-label={`Cart, ${count} items`}
              className="relative grid size-11 shrink-0 place-items-center rounded-full bg-lagoon text-white transition hover:bg-lagoon-700"
            >
              <ShoppingBag aria-hidden className="h-4 w-4" />
              {count > 0 && (
                <span className="absolute -right-0.5 -top-0.5 grid min-h-5 min-w-5 place-items-center rounded-full bg-danfo px-1 text-[0.65rem] font-bold text-ink">
                  {count}
                </span>
              )}
            </Link>
          )}
          <button
            type="button"
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-controls="mobile-main-navigation"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((open) => !open)}
            className={`grid size-11 place-items-center rounded-full transition-colors ${
              lightText
                ? "text-white hover:bg-white/15"
                : "text-ink hover:bg-lagoon/10"
            }`}
          >
            {mobileMenuOpen ? (
              <X aria-hidden className="h-5 w-5" />
            ) : (
              <Menu aria-hidden className="h-5 w-5" />
            )}
          </button>
        </div>

        <form
          action="/products"
          role="search"
          className="order-3 w-full min-w-0 lg:order-none lg:mx-2 lg:flex-1"
        >
          <label className="relative block">
            <span className="sr-only">Search products</span>
            <Search
              aria-hidden
              className={`absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${lightText ? "text-white/70" : "text-ink/50"}`}
            />
            <input
              name="q"
              type="search"
              placeholder="Search products and brands"
              className={`min-h-11 w-full rounded-full border py-2.5 pl-10 pr-4 text-sm leading-none focus:outline-none ${
                lightText
                  ? "border-white/35 bg-white/10 text-white placeholder:text-white/70 focus:border-white"
                  : "border-lagoon/15 bg-white/70 text-ink placeholder:text-ink/50 focus:border-lagoon"
              }`}
            />
          </label>
        </form>

        <nav
          aria-label="Main"
          className={`ml-auto hidden shrink-0 items-center justify-end gap-1 whitespace-nowrap text-xs font-medium lg:flex ${lightText ? "text-white" : "text-ink"}`}
        >
          {user?.role !== "super_admin" && (
            <Link href="/products" className={navItemClass}>
              Shop
            </Link>
          )}
          {user?.role !== "super_admin" && (
            <Link href="/wishlist" className={navItemClass}>
              <Heart aria-hidden className="mr-1.5 h-4 w-4" />
              Wishlist
              {wishlistCount > 0 && (
                <span className="ml-1.5 rounded-full bg-danfo px-1.5 py-0.5 text-[0.65rem] font-bold text-ink">
                  {wishlistCount}
                </span>
              )}
            </Link>
          )}
          {ready && user && (
            <>
              {user.role === "super_admin" && (
                <Link href="/admin" className={navItemClass}>
                  Admin
                </Link>
              )}
              {user.role === "store_admin" && (
                <>
                  <Link href="/" className={navItemClass}>
                    Home
                  </Link>
                  <Link href="/seller" className={navItemClass}>
                    My store
                  </Link>
                </>
              )}
              <Link href="/profile" className={navItemClass}>
                Profile
              </Link>
              {user.role !== "super_admin" && (
                <Link href="/orders" className={navItemClass}>
                  Orders
                </Link>
              )}
              <button onClick={signOut} className={navItemClass}>
                <span className="md:hidden">Exit</span>
                <span className="hidden md:inline">Sign out</span>
              </button>
            </>
          )}
          {ready && !user && (
            <Link
              href="/login"
              className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-3 py-2 text-[0.76rem] font-semibold transition-colors sm:text-sm ${
                lightText
                  ? "bg-white text-lagoon hover:bg-white/90"
                  : "bg-lagoon text-white hover:bg-lagoon-700"
              }`}
            >
              Sign in
            </Link>
          )}
          {user?.role !== "super_admin" && (
            <Link
              href="/cart"
              aria-label={`Cart, ${count} items`}
              className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-lagoon px-2.5 py-2 text-white transition hover:bg-lagoon-700 sm:gap-2 sm:px-4"
            >
              <ShoppingBag aria-hidden className="h-4 w-4" />
              <span className="hidden sm:inline">Cart</span>
              {count > 0 && (
                <span className="min-w-[1.25rem] rounded-full bg-danfo px-1.5 text-[0.7rem] font-bold text-ink">
                  {count}
                </span>
              )}
            </Link>
          )}
        </nav>

        <nav
          id="mobile-main-navigation"
          aria-label="Main"
          aria-hidden={!mobileMenuOpen}
          className={`${mobileMenuOpen ? "grid" : "hidden"} order-4 w-full grid-cols-2 gap-1 rounded-2xl p-2 lg:hidden ${
            lightText
              ? "bg-lagoon-900/90"
              : "bg-white/95 shadow-lg shadow-lagoon-900/10"
          }`}
        >
          {user?.role !== "super_admin" && (
            <Link
              href="/products"
              onClick={() => setMobileMenuOpen(false)}
              className={mobileNavItemClass}
            >
              Shop
            </Link>
          )}
          {user?.role !== "super_admin" && (
            <Link
              href="/wishlist"
              onClick={() => setMobileMenuOpen(false)}
              className={mobileNavItemClass}
            >
              <Heart aria-hidden className="mr-2 h-4 w-4" />
              Wishlist
              {wishlistCount > 0 && (
                <span className="ml-2 rounded-full bg-danfo px-1.5 py-0.5 text-[0.65rem] font-bold text-ink">
                  {wishlistCount}
                </span>
              )}
            </Link>
          )}
          {ready && user && (
            <>
              {user.role === "super_admin" && (
                <Link
                  href="/admin"
                  onClick={() => setMobileMenuOpen(false)}
                  className={mobileNavItemClass}
                >
                  Admin
                </Link>
              )}
              {user.role === "store_admin" && (
                <>
                  <Link
                    href="/"
                    onClick={() => setMobileMenuOpen(false)}
                    className={mobileNavItemClass}
                  >
                    Home
                  </Link>
                  <Link
                    href="/seller"
                    onClick={() => setMobileMenuOpen(false)}
                    className={mobileNavItemClass}
                  >
                    My store
                  </Link>
                </>
              )}
              <Link
                href="/profile"
                onClick={() => setMobileMenuOpen(false)}
                className={mobileNavItemClass}
              >
                Profile
              </Link>
              {user.role !== "super_admin" && (
                <Link
                  href="/orders"
                  onClick={() => setMobileMenuOpen(false)}
                  className={mobileNavItemClass}
                >
                  Orders
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  signOut();
                }}
                className={mobileNavItemClass}
              >
                Sign out
              </button>
            </>
          )}
          {ready && !user && (
            <Link
              href="/login"
              onClick={() => setMobileMenuOpen(false)}
              className={mobileNavItemClass}
            >
              Sign in
            </Link>
          )}
        </nav>
        <nav
          aria-label="Shop by category"
          className={`category-navigation order-5 w-full min-w-0 overflow-hidden border-t px-1 pt-2 ${
            lightText
              ? "border-white/20 text-white"
              : "border-lagoon/10 text-ink"
          }`}
        >
          <div className="category-marquee flex w-max">
            {[0, 1].map((copy) => (
              <div
                key={copy}
                aria-hidden={copy === 1}
                className="flex shrink-0 gap-1 pr-1"
              >
                {categories.map((category) => (
                  <Link
                    key={category.id}
                    href={`/category/${category.slug}`}
                    tabIndex={copy === 1 ? -1 : undefined}
                    className={`inline-flex min-h-10 shrink-0 items-center rounded-full px-3 py-2 text-xs font-medium transition-colors sm:text-sm ${
                      lightText ? "hover:bg-white/15" : "hover:bg-lagoon/10"
                    }`}
                  >
                    {category.name}
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </nav>
      </div>
    </header>
  );
}

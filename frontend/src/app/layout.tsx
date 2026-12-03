import "@fontsource-variable/unbounded";
import "@fontsource-variable/schibsted-grotesk";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { CartProvider } from "@/lib/cart";
import { WishlistProvider } from "@/lib/wishlist";
import { AuthProvider } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { GlobalLoader, LoadingProvider } from "@/components/global-loader";
import { AnalyticsConsent } from "@/components/analytics-consent";

export const metadata: Metadata = {
  title: "ShopNest Nigeria",
  description: "Marketplace for everyday shopping in Nigeria",
};

export const viewport: Viewport = { themeColor: "#0F4C5C" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <LoadingProvider>
          <AuthProvider>
            <WishlistProvider>
              <CartProvider>
                <GlobalLoader />
                <AnalyticsConsent />
                <SiteHeader />
                {children}
                <SiteFooter />
              </CartProvider>
            </WishlistProvider>
          </AuthProvider>
        </LoadingProvider>
      </body>
    </html>
  );
}

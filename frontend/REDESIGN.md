# ShopNest redesign + checkout notes

## Libraries
- @shadergradient/react (runs on @react-three/fiber + three): hero gradient (src/components/fx)
- Category tiles use a real product photo from each category (src/components/category-showcase.tsx); the earlier 3D market scene was removed
- liquid-logo (shader ported): src/components/fx/LiquidLogo.tsx
- liquid-glass-js (vendored, patched): public/vendor/liquid-glass, wrapper GlassActions.tsx
- scroll-world (engine vendored, disabled): needs clips from the paid scroll-world skill; config in src/lib/world.config.ts
Effects switch off for reduced-motion, data-saver, 2G, <4 cores or no WebGL (src/lib/use-fx.ts).

## Sign-in and payment flow
/login -> /checkout (collects delivery address, syncs cart to API, creates order, asks API to start Paystack) -> Paystack
-> /orders/<reference> (API verifies with Paystack, marks order paid) -> /orders.
Unpaid orders show "Pay now" on /orders.

## Backend changes required (already in the backend zip)
- Login now returns a signed JWT; the API no longer trusts x-user-id or unsigned bearer values.
- /api/auth/register ignores `role` (it used to let anyone create an admin).
- New /api/payments/initialize, GET /api/payments/verify/:reference, signed POST /api/webhooks/paystack.
- Set JWT_SECRET (production refuses to start without a real one) and PAYSTACK_SECRET_KEY.
- In the Paystack dashboard set the webhook URL to https://<api-host>/api/webhooks/paystack.

## Known gaps
- Delivery address is now required at checkout and stored on the order. Run the new migration (prisma/migrations/202610100001_order_shipping_address) before deploying. Saved address books (the existing Address table) are not wired up; the form just remembers the last address on the device.
- Tax is 7% in the API (Nigeria's VAT is 7.5%). Confirm the rate you intend.
- Without a database the API's in-memory fallback trusts client-sent cart prices; with Postgres it prices from the catalogue.
- Session token is kept in localStorage. An httpOnly cookie would be safer against XSS.
- Database-mode branches of the payment code are untested here (Prisma engines couldn't be downloaded in my sandbox); the in-memory path is tested.

## Catalog additions
- Furniture, Vehicles, and Property each include ten sample listings with NGN prices and Unsplash photos.
- Listings and categories are included in the backend seed and in-memory catalog. Run `npm run db:seed` from `backend` to add them to a database-backed store.
- Prices and listing photos are illustrative; confirm seller details before using them as live inventory.

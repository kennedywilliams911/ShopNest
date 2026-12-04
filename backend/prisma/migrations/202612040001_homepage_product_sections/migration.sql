ALTER TABLE "Product"
ADD COLUMN "showInPickedForToday" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "showInDealsWorthGrabbing" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Product"
SET "showInPickedForToday" = true
WHERE "slug" IN (
  'markethub-x12-smartphone',
  'vivid-wireless-earbuds',
  'markethub-pro-14-laptop'
);

UPDATE "Product"
SET "showInDealsWorthGrabbing" = true
WHERE "slug" IN (
  'vivid-wireless-earbuds',
  'fresh-family-grocery-pack',
  'markethub-pro-14-laptop',
  'premium-stainless-steel-wristwatch'
);

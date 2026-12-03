UPDATE "Product"
SET "shortDescription" = COALESCE(
  NULLIF(LEFT(BTRIM("description"), 180), ''),
  'Product summary unavailable'
)
WHERE "shortDescription" IS NULL OR BTRIM("shortDescription") = '';

ALTER TABLE "Product"
ALTER COLUMN "shortDescription" SET NOT NULL;

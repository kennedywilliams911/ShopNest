ALTER TYPE "PaymentStatus" ADD VALUE 'PARTIAL';

ALTER TABLE "Order"
ADD COLUMN "upfrontAmount" DECIMAL(12, 2) NOT NULL DEFAULT 0,
ADD COLUMN "amountPaid" DECIMAL(12, 2) NOT NULL DEFAULT 0,
ADD COLUMN "deliveryBalance" DECIMAL(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE "OrderItem"
ADD COLUMN "isPreOrder" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Order"
SET "upfrontAmount" = "total",
    "amountPaid" = CASE WHEN "paymentStatus" = 'SUCCESS' THEN "total" ELSE 0 END
WHERE "isPreOrder" = true;

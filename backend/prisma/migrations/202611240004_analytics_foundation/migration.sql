ALTER TABLE "User"
ADD COLUMN "marketingOptIn" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Product"
ADD COLUMN "unitCost" DECIMAL(12,2);

ALTER TABLE "Order"
ADD COLUMN "discount" DECIMAL(12,2),
ADD COLUMN "shippingCost" DECIMAL(12,2);

ALTER TABLE "OrderItem"
ADD COLUMN "unitCost" DECIMAL(12,2);

CREATE TABLE "AnalyticsEvent" (
    "id" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "productId" TEXT,
    "orderId" TEXT,
    "source" TEXT,
    "medium" TEXT,
    "campaign" TEXT,
    "referrer" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnalyticsEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProductReturn" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProductReturn_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CartReminder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "cartUpdatedAt" TIMESTAMP(3) NOT NULL,
    "potentialRevenue" DECIMAL(12,2) NOT NULL,
    "sentAt" TIMESTAMP(3),
    "recoveredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CartReminder_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CartReminder_userId_cartUpdatedAt_key"
ON "CartReminder"("userId", "cartUpdatedAt");

CREATE INDEX "AnalyticsEvent_sessionId_createdAt_idx"
ON "AnalyticsEvent"("sessionId", "createdAt");
CREATE INDEX "AnalyticsEvent_visitorId_createdAt_idx"
ON "AnalyticsEvent"("visitorId", "createdAt");
CREATE INDEX "AnalyticsEvent_eventType_createdAt_idx"
ON "AnalyticsEvent"("eventType", "createdAt");
CREATE INDEX "AnalyticsEvent_productId_createdAt_idx"
ON "AnalyticsEvent"("productId", "createdAt");
CREATE INDEX "ProductReturn_orderId_createdAt_idx"
ON "ProductReturn"("orderId", "createdAt");
CREATE INDEX "ProductReturn_orderItemId_idx"
ON "ProductReturn"("orderItemId");
CREATE INDEX "CartReminder_sentAt_recoveredAt_idx"
ON "CartReminder"("sentAt", "recoveredAt");

ALTER TABLE "ProductReturn"
ADD CONSTRAINT "ProductReturn_orderId_fkey"
FOREIGN KEY ("orderId") REFERENCES "Order"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductReturn"
ADD CONSTRAINT "ProductReturn_orderItemId_fkey"
FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CartReminder"
ADD CONSTRAINT "CartReminder_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

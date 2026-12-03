-- Delivery address snapshot stored on each order.
ALTER TABLE "Order" ADD COLUMN "shippingAddress" JSONB;

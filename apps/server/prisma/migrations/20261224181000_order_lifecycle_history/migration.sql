-- Safely migrate OrderStatus enum from (pending, confirmed, preparing, out_for_delivery, delivered, cancelled)
-- to (placed, accepted, preparing, out_for_delivery, delivered, cancelled)
CREATE TYPE "OrderStatus_new" AS ENUM (
  'placed',
  'accepted',
  'preparing',
  'out_for_delivery',
  'delivered',
  'cancelled'
);

ALTER TABLE "orders" ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "orders"
  ALTER COLUMN "status" TYPE "OrderStatus_new"
  USING (
    CASE "status"::text
      WHEN 'pending' THEN 'placed'::"OrderStatus_new"
      WHEN 'confirmed' THEN 'placed'::"OrderStatus_new"
      ELSE "status"::text::"OrderStatus_new"
    END
  );

DROP TYPE "OrderStatus";
ALTER TYPE "OrderStatus_new" RENAME TO "OrderStatus";

ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'placed';

-- Create OrderStatusActor enum
CREATE TYPE "OrderStatusActor" AS ENUM ('user', 'simulator', 'system');

-- Create order_status_history table
CREATE TABLE "order_status_history" (
  "id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "from_status" "OrderStatus",
  "to_status" "OrderStatus" NOT NULL,
  "actor" "OrderStatusActor" NOT NULL,
  "reason" VARCHAR(300),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "order_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "orders_status_updated_at_idx" ON "orders"("status", "updated_at");

-- CreateIndex
CREATE INDEX "order_status_history_order_id_created_at_idx" ON "order_status_history"("order_id", "created_at");

-- AddForeignKey
ALTER TABLE "order_status_history"
  ADD CONSTRAINT "order_status_history_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "orders"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill initial status history entries for any pre-existing orders
INSERT INTO "order_status_history" ("id", "order_id", "from_status", "to_status", "actor", "reason", "created_at")
SELECT
  gen_random_uuid(),
  o."id",
  NULL,
  o."status",
  'system'::"OrderStatusActor",
  'Backfilled during order lifecycle migration',
  o."created_at"
FROM "orders" o
WHERE NOT EXISTS (
  SELECT 1 FROM "order_status_history" h WHERE h."order_id" = o."id"
);

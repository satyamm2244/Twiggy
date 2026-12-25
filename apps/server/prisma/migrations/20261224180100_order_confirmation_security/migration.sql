-- AlterTable
ALTER TABLE "order_confirmations" ADD COLUMN     "expected_total_inr" DECIMAL(10,2) NOT NULL,
ADD COLUMN     "high_value_approval_hash" VARCHAR(64),
ADD COLUMN     "high_value_approved_at" TIMESTAMP(3),
ADD COLUMN     "order_id" UUID,
ADD COLUMN     "requires_high_value_approval" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "token_hash" VARCHAR(64) NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "order_confirmations_token_hash_key" ON "order_confirmations"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "order_confirmations_high_value_approval_hash_key" ON "order_confirmations"("high_value_approval_hash");

-- CreateIndex
CREATE UNIQUE INDEX "order_confirmations_order_id_key" ON "order_confirmations"("order_id");

-- CreateIndex
CREATE INDEX "order_confirmations_user_id_cart_id_status_idx" ON "order_confirmations"("user_id", "cart_id", "status");

-- AddForeignKey
ALTER TABLE "order_confirmations" ADD CONSTRAINT "order_confirmations_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;


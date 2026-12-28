-- CreateTable
CREATE TABLE "plan_orders" (
    "id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "buyer_name" TEXT NOT NULL,
    "studio_name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "whatsapp" TEXT NOT NULL,
    "campaign" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "mp_subscription_id" TEXT,
    "mp_payment_id" TEXT,
    "paid_at" TIMESTAMP(3),
    "paid_until" TIMESTAMP(3),
    "company_id" TEXT,
    "access_used_at" TIMESTAMP(3),
    "problem" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "plan_orders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "plan_orders_token_hash_key" ON "plan_orders"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "plan_orders_mp_subscription_id_key" ON "plan_orders"("mp_subscription_id");

-- CreateIndex
CREATE UNIQUE INDEX "plan_orders_company_id_key" ON "plan_orders"("company_id");

-- CreateIndex
CREATE INDEX "plan_orders_email_created_at_idx" ON "plan_orders"("email", "created_at");

-- CreateIndex
CREATE INDEX "plan_orders_created_at_idx" ON "plan_orders"("created_at");

-- AddForeignKey
ALTER TABLE "plan_orders" ADD CONSTRAINT "plan_orders_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;


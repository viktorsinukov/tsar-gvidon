-- Корзина по прототипу: уточнения допов, подарок за отзыв, общая оплата нескольких бань, тестовая оплата.
ALTER TABLE "owner_extras" ADD COLUMN "note" TEXT;
ALTER TABLE "baths" ADD COLUMN "review_gift" TEXT;
ALTER TABLE "orders" ADD COLUMN "group_id" UUID;
ALTER TABLE "orders" ADD COLUMN "payment_id" UUID;
CREATE INDEX "orders_group_id_idx" ON "orders"("group_id");

CREATE TYPE "PaymentMethod" AS ENUM ('card', 'sbp', 'certificate', 'invoice');
CREATE TYPE "PaymentStatus" AS ENUM ('paid', 'refunded', 'partially_refunded');

CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'test',
    "method" "PaymentMethod" NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'paid',
    "amount" INTEGER NOT NULL,
    "bonus_used" INTEGER NOT NULL DEFAULT 0,
    "cert_used" INTEGER NOT NULL DEFAULT 0,
    "deposit" INTEGER NOT NULL DEFAULT 0,
    "refunded" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "payments_client_id_created_at_idx" ON "payments"("client_id", "created_at");

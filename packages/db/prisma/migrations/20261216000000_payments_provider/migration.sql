-- Платёжный сервис (ЮKassa): заказ ждёт оплаты, деньги замораживаются до решения владельца
ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'awaiting_payment' BEFORE 'awaiting_confirmation';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'pending' BEFORE 'paid';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'authorized' BEFORE 'paid';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'canceled' BEFORE 'paid';

ALTER TABLE "payments"
  ADD COLUMN "provider_payment_id" TEXT,
  ADD COLUMN "confirmation_url" TEXT,
  ADD COLUMN "captured" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "expires_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "payments_captured_nonneg" CHECK ("captured" >= 0);
CREATE UNIQUE INDEX "payments_provider_payment_id_key" ON "payments"("provider_payment_id");

ALTER TABLE "orders"
  ADD COLUMN "deposit_state" TEXT NOT NULL DEFAULT 'held',
  ADD COLUMN "deposit_returned" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "orders_deposit_state_valid" CHECK ("deposit_state" IN ('held', 'returned', 'disputed')),
  ADD CONSTRAINT "orders_deposit_returned_range" CHECK ("deposit_returned" >= 0 AND "deposit_returned" <= "deposit");

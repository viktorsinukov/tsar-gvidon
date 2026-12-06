-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('pending', 'paid');

-- CreateEnum
CREATE TYPE "ServiceCode" AS ENUM ('show_extras', 'push', 'demand', 'breach_pickup', 'review_gift');

-- AlterTable
ALTER TABLE "partner_profiles" ADD COLUMN     "brand_requested_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "payouts" (
    "id" UUID NOT NULL,
    "recipient_id" UUID NOT NULL,
    "period_index" INTEGER NOT NULL,
    "period_start" TIMESTAMPTZ(3) NOT NULL,
    "period_end" TIMESTAMPTZ(3) NOT NULL,
    "accrued" BIGINT NOT NULL,
    "withheld" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "status" "PayoutStatus" NOT NULL DEFAULT 'pending',
    "paid_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "owner_services" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "code" "ServiceCode" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "owner_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bath_boosts" (
    "id" UUID NOT NULL,
    "bath_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bath_boosts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bonus_txs" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "order_id" UUID,
    "idempotency_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bonus_txs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referral_visits" (
    "id" UUID NOT NULL,
    "inviter_id" UUID NOT NULL,
    "ip_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referral_visits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payouts_period_index_status_idx" ON "payouts"("period_index", "status");

-- CreateIndex
CREATE UNIQUE INDEX "payouts_recipient_id_period_index_key" ON "payouts"("recipient_id", "period_index");

-- CreateIndex
CREATE UNIQUE INDEX "owner_services_owner_id_code_key" ON "owner_services"("owner_id", "code");

-- CreateIndex
CREATE INDEX "bath_boosts_bath_id_ends_at_idx" ON "bath_boosts"("bath_id", "ends_at");

-- CreateIndex
CREATE UNIQUE INDEX "bonus_txs_idempotency_key_key" ON "bonus_txs"("idempotency_key");

-- CreateIndex
CREATE INDEX "bonus_txs_user_id_created_at_idx" ON "bonus_txs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "referral_visits_inviter_id_created_at_idx" ON "referral_visits"("inviter_id", "created_at");

-- CreateIndex
CREATE INDEX "ledger_entries_payout_id_idx" ON "ledger_entries"("payout_id");

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_payout_id_fkey" FOREIGN KEY ("payout_id") REFERENCES "payouts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Целостность денег
ALTER TABLE "payouts"
  ADD CONSTRAINT "payouts_amounts" CHECK ("accrued" >= 0 AND "withheld" >= 0 AND "total" = "accrued" - "withheld" AND "total" > 0),
  ADD CONSTRAINT "payouts_period_valid" CHECK ("period_end" > "period_start"),
  ADD CONSTRAINT "payouts_paid_consistent" CHECK (("status" = 'paid') = ("paid_at" IS NOT NULL));

ALTER TABLE "bonus_txs"
  ADD CONSTRAINT "bonus_txs_amount_nonzero" CHECK ("amount" <> 0 AND abs("amount") <= 100000000);

ALTER TABLE "bath_boosts"
  ADD CONSTRAINT "bath_boosts_period_valid" CHECK ("ends_at" > "starts_at");

-- Бонусы только дополняются
CREATE TRIGGER bonus_txs_append_only
  BEFORE UPDATE OR DELETE ON "bonus_txs"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- Выплаченную выплату не изменить
CREATE OR REPLACE FUNCTION payouts_freeze_paid() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'paid' THEN
    RAISE EXCEPTION 'paid payout % is immutable', OLD.id;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER payouts_paid_immutable
  BEFORE UPDATE OR DELETE ON "payouts"
  FOR EACH ROW EXECUTE FUNCTION payouts_freeze_paid();

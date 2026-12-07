-- Подарочные сертификаты.
ALTER TABLE "payments" ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'booking';

CREATE TYPE "CertificateStatus" AS ENUM ('scheduled', 'sent', 'active', 'refunded', 'expired');

CREATE TABLE "gift_certificates" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "card_token" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "balance" INTEGER NOT NULL,
    "buyer_id" UUID NOT NULL,
    "from_name" TEXT NOT NULL,
    "recipient_name" TEXT NOT NULL,
    "recipient_phone_hash" TEXT NOT NULL,
    "recipient_phone_enc" BYTEA NOT NULL,
    "recipient_last4" TEXT NOT NULL,
    "recipient_user_id" UUID,
    "email_enc" BYTEA,
    "email_to" TEXT NOT NULL DEFAULT 'recipient',
    "message" TEXT,
    "send_at" TIMESTAMPTZ(3) NOT NULL,
    "sent_at" TIMESTAMPTZ(3),
    "activated_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "CertificateStatus" NOT NULL DEFAULT 'scheduled',
    "payment_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "gift_certificates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "gift_certificates_balance_check" CHECK ("balance" >= 0 AND "balance" <= "amount")
);
CREATE UNIQUE INDEX "gift_certificates_code_key" ON "gift_certificates"("code");
CREATE UNIQUE INDEX "gift_certificates_card_token_key" ON "gift_certificates"("card_token");
CREATE INDEX "gift_certificates_recipient_phone_hash_idx" ON "gift_certificates"("recipient_phone_hash");
CREATE INDEX "gift_certificates_recipient_user_id_idx" ON "gift_certificates"("recipient_user_id");
CREATE INDEX "gift_certificates_buyer_id_created_at_idx" ON "gift_certificates"("buyer_id", "created_at");
CREATE INDEX "gift_certificates_status_send_at_idx" ON "gift_certificates"("status", "send_at");

CREATE TABLE "certificate_txs" (
    "id" UUID NOT NULL,
    "certificate_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "group_id" UUID,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "certificate_txs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "certificate_txs_certificate_id_created_at_idx" ON "certificate_txs"("certificate_id", "created_at");
ALTER TABLE "certificate_txs" ADD CONSTRAINT "certificate_txs_certificate_id_fkey" FOREIGN KEY ("certificate_id") REFERENCES "gift_certificates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "certificate_claims" (
    "id" UUID NOT NULL,
    "certificate_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "certificate_claims_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "certificate_claims_certificate_id_created_at_idx" ON "certificate_claims"("certificate_id", "created_at");

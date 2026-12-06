-- База потенциальных владельцев: телефон зашифрован, совпадения ищутся по HMAC.
CREATE TYPE "LeadStatus" AS ENUM ('new', 'invited', 'registered', 'declined', 'do_not_contact');

CREATE TABLE "owner_leads" (
    "id" UUID NOT NULL,
    "phone_hash" TEXT NOT NULL,
    "phone_enc" BYTEA NOT NULL,
    "phone_last4" TEXT NOT NULL,
    "name" TEXT,
    "city" TEXT,
    "source" TEXT,
    "link" TEXT,
    "status" "LeadStatus" NOT NULL DEFAULT 'new',
    "note" TEXT,
    "user_id" UUID,
    "invited_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "owner_leads_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "owner_leads_phone_hash_key" ON "owner_leads"("phone_hash");
CREATE INDEX "owner_leads_status_idx" ON "owner_leads"("status");
CREATE INDEX "owner_leads_user_id_idx" ON "owner_leads"("user_id");

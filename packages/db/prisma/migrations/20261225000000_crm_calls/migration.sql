-- CRM этап 5: телефония
CREATE TYPE "CrmCallDirection" AS ENUM ('inbound', 'outbound');
CREATE TYPE "CrmCallStatus" AS ENUM ('ringing', 'answered', 'completed', 'missed', 'failed');

CREATE TABLE "crm_calls" (
  "id" UUID NOT NULL,
  "provider" TEXT NOT NULL,
  "provider_call_id" TEXT NOT NULL,
  "direction" "CrmCallDirection" NOT NULL,
  "status" "CrmCallStatus" NOT NULL DEFAULT 'ringing',
  "phone_hash" TEXT,
  "phone_enc" BYTEA,
  "phone_last4" TEXT,
  "contact_id" UUID,
  "deal_id" UUID,
  "staff_id" UUID,
  "extension" TEXT,
  "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "answered_at" TIMESTAMPTZ(3),
  "ended_at" TIMESTAMPTZ(3),
  "duration_sec" INTEGER,
  "recording_ref" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "crm_calls_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "crm_calls_provider_provider_call_id_key" ON "crm_calls"("provider", "provider_call_id");
CREATE INDEX "crm_calls_contact_id_started_at_idx" ON "crm_calls"("contact_id", "started_at");
CREATE INDEX "crm_calls_staff_id_started_at_idx" ON "crm_calls"("staff_id", "started_at");
CREATE INDEX "crm_calls_status_started_at_idx" ON "crm_calls"("status", "started_at");

CREATE TABLE "crm_staff_phones" (
  "user_id" UUID NOT NULL,
  "extension" TEXT NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "crm_staff_phones_pkey" PRIMARY KEY ("user_id")
);
CREATE UNIQUE INDEX "crm_staff_phones_extension_key" ON "crm_staff_phones"("extension");

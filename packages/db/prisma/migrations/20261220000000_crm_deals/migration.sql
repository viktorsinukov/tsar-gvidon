-- CRM этап 1: воронки, этапы, контакты, сделки, история
CREATE TYPE "CrmContactKind" AS ENUM ('person', 'company');
CREATE TYPE "CrmStageKind" AS ENUM ('open', 'won', 'lost');
CREATE TYPE "CrmDealStatus" AS ENUM ('open', 'won', 'lost');

CREATE TABLE "crm_pipelines" (
  "id" UUID NOT NULL,
  "key" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sort" INTEGER NOT NULL DEFAULT 0,
  "lost_reasons" TEXT[],
  "sources" TEXT[],
  CONSTRAINT "crm_pipelines_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "crm_pipelines_key_key" ON "crm_pipelines"("key");

CREATE TABLE "crm_stages" (
  "id" UUID NOT NULL,
  "pipeline_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "sort" INTEGER NOT NULL,
  "kind" "CrmStageKind" NOT NULL DEFAULT 'open',
  "exit_criteria" TEXT,
  "norm_days" INTEGER,
  CONSTRAINT "crm_stages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "crm_stages_pipeline_id_sort_idx" ON "crm_stages"("pipeline_id", "sort");

CREATE TABLE "crm_contacts" (
  "id" UUID NOT NULL,
  "kind" "CrmContactKind" NOT NULL DEFAULT 'person',
  "name" TEXT NOT NULL,
  "company" TEXT,
  "position" TEXT,
  "city" TEXT,
  "phone_hash" TEXT,
  "phone_enc" BYTEA,
  "phone_last4" TEXT,
  "email_enc" BYTEA,
  "source" TEXT,
  "consent_pd_at" TIMESTAMPTZ(3),
  "consent_ads_at" TIMESTAMPTZ(3),
  "consent_note" TEXT,
  "note" TEXT,
  "owner_id" UUID NOT NULL,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "crm_contacts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "crm_contacts_phone_hash_key" ON "crm_contacts"("phone_hash");
CREATE INDEX "crm_contacts_owner_id_idx" ON "crm_contacts"("owner_id");
CREATE INDEX "crm_contacts_name_idx" ON "crm_contacts"("name");

CREATE TABLE "crm_deals" (
  "id" UUID NOT NULL,
  "pipeline_id" UUID NOT NULL,
  "stage_id" UUID NOT NULL,
  "contact_id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "amount_kopecks" INTEGER,
  "owner_id" UUID NOT NULL,
  "status" "CrmDealStatus" NOT NULL DEFAULT 'open',
  "lost_reason" TEXT,
  "source" TEXT,
  "expected_close" DATE,
  "fields" JSONB NOT NULL DEFAULT '{}',
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  "stage_changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closed_at" TIMESTAMPTZ(3),
  CONSTRAINT "crm_deals_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "crm_deals_pipeline_id_stage_id_idx" ON "crm_deals"("pipeline_id", "stage_id");
CREATE INDEX "crm_deals_owner_id_status_idx" ON "crm_deals"("owner_id", "status");
CREATE INDEX "crm_deals_contact_id_idx" ON "crm_deals"("contact_id");

CREATE TABLE "crm_activities" (
  "id" UUID NOT NULL,
  "deal_id" UUID,
  "contact_id" UUID,
  "author_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "text" TEXT,
  "data" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "crm_activities_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "crm_activities_deal_id_created_at_idx" ON "crm_activities"("deal_id", "created_at");
CREATE INDEX "crm_activities_contact_id_created_at_idx" ON "crm_activities"("contact_id", "created_at");

ALTER TABLE "crm_stages" ADD CONSTRAINT "crm_stages_pipeline_id_fkey" FOREIGN KEY ("pipeline_id") REFERENCES "crm_pipelines"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "crm_deals" ADD CONSTRAINT "crm_deals_pipeline_id_fkey" FOREIGN KEY ("pipeline_id") REFERENCES "crm_pipelines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "crm_deals" ADD CONSTRAINT "crm_deals_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "crm_stages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "crm_deals" ADD CONSTRAINT "crm_deals_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "crm_contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "crm_activities" ADD CONSTRAINT "crm_activities_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "crm_deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "crm_activities" ADD CONSTRAINT "crm_activities_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "crm_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

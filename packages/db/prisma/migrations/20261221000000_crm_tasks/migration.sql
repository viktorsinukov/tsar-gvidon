-- CRM этап 2: задачи и напоминания
CREATE TYPE "CrmTaskKind" AS ENUM ('call', 'meeting', 'email', 'other');

CREATE TABLE "crm_tasks" (
  "id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "kind" "CrmTaskKind" NOT NULL DEFAULT 'call',
  "due_at" TIMESTAMPTZ(3) NOT NULL,
  "deal_id" UUID,
  "contact_id" UUID,
  "assignee_id" UUID NOT NULL,
  "created_by" UUID NOT NULL,
  "done_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "crm_tasks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "crm_tasks_assignee_id_done_at_due_at_idx" ON "crm_tasks"("assignee_id", "done_at", "due_at");
CREATE INDEX "crm_tasks_deal_id_idx" ON "crm_tasks"("deal_id");
CREATE INDEX "crm_tasks_contact_id_idx" ON "crm_tasks"("contact_id");

ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_tasks_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "crm_deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_tasks_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "crm_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

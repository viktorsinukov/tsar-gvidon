-- Автоматизация CRM проверяла привязку к сайту у одних и тех же 100 контактов:
-- остальные не доходили до проверки. Теперь проверенные уходят в конец очереди.
ALTER TABLE "crm_contacts" ADD COLUMN "relink_checked_at" TIMESTAMPTZ(3);
CREATE INDEX "crm_contacts_relink_queue_idx" ON "crm_contacts" ("relink_checked_at" ASC NULLS FIRST) WHERE "site_user_id" IS NULL;

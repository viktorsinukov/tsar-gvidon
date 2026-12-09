-- Напоминания сотрудникам в Telegram: отметки, чтобы не присылать одно и то же дважды
ALTER TABLE "crm_tasks" ADD COLUMN "reminded_at" TIMESTAMPTZ(3);
ALTER TABLE "crm_inbox_state" ADD COLUMN "notified_at" TIMESTAMPTZ(3);

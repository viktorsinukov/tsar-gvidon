-- Отдельный контур анкеты здоровья (152-ФЗ, ст. 10 — специальная категория):
-- анкета — в своей таблице, а не в общей таблице заявок; каждый просмотр банщиком — в журнал, который нельзя изменить.

CREATE TABLE "bather_health_forms" (
  "request_id" UUID NOT NULL,
  "data_enc"   BYTEA NOT NULL,
  "consent_at" TIMESTAMPTZ(3) NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "bather_health_forms_pkey" PRIMARY KEY ("request_id"),
  CONSTRAINT "bather_health_forms_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "bather_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Перенос уже заполненных анкет (шифротекст тот же: контекст шифрования привязан к id заявки)
INSERT INTO "bather_health_forms" ("request_id", "data_enc", "consent_at")
SELECT "id", "health_enc", coalesce("health_consent_at", now())
FROM "bather_requests"
WHERE "health_enc" IS NOT NULL AND length("health_enc") > 0;

ALTER TABLE "bather_requests" DROP COLUMN "health_enc", DROP COLUMN "health_consent_at";

-- Журнал просмотров: кто и когда открыл анкету. Без данных о здоровье; ссылки на заявку нет намеренно — журнал переживает удаление анкеты.
CREATE TABLE "health_access_log" (
  "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
  "request_id"  UUID NOT NULL,
  "viewer_id"   UUID NOT NULL,
  "viewer_role" TEXT NOT NULL,
  "at"          TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "health_access_log_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "health_access_log_role" CHECK ("viewer_role" IN ('bather'))
);
CREATE INDEX "health_access_log_request_idx" ON "health_access_log" ("request_id", "at");

CREATE OR REPLACE FUNCTION forbid_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'append_only: % нельзя изменять или удалять', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER health_access_log_append_only BEFORE UPDATE OR DELETE ON "health_access_log" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER health_access_log_no_truncate BEFORE TRUNCATE ON "health_access_log" FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();

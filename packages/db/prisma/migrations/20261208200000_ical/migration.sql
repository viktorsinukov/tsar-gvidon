-- Синхронизация календарей через iCal: занятость из внешних календарей и адрес импорта у бани.
ALTER TYPE "BlockKind" ADD VALUE 'external';

ALTER TABLE "baths" ADD COLUMN "ical_import_url" TEXT,
ADD COLUMN "ical_synced_at" TIMESTAMPTZ(3),
ADD COLUMN "ical_sync_note" TEXT;

ALTER TABLE "baths" ADD CONSTRAINT "baths_ical_url_https" CHECK ("ical_import_url" IS NULL OR ("ical_import_url" LIKE 'https://%' AND length("ical_import_url") <= 2000));

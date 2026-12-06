-- Ограничения целостности, которые Prisma не умеет описывать в схеме.
-- Защищают данные даже от ошибки в коде приложения.

-- Деньги не бывают отрицательными
ALTER TABLE "baths"
  ADD CONSTRAINT "baths_prices_nonneg" CHECK (
    "price_day1" > 0 AND "price_day2" >= 0 AND "price_day3plus" >= 0
    AND "deposit" >= 0 AND "cleaning_fee" >= 0
  ),
  ADD CONSTRAINT "baths_year_sane" CHECK ("year" BETWEEN 1990 AND 2100),
  ADD CONSTRAINT "baths_capacity_sane" CHECK ("capacity" BETWEEN 1 AND 100);

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_amounts_nonneg" CHECK (
    "rent_total" >= 0 AND "delivery_total" >= 0 AND "extras_total" >= 0
    AND "order_total" >= 0 AND "deposit" >= 0
  ),
  ADD CONSTRAINT "orders_total_consistent" CHECK ("order_total" = "rent_total" + "delivery_total" + "extras_total"),
  ADD CONSTRAINT "orders_period_valid" CHECK ("pickup_at" > "delivery_at");

ALTER TABLE "order_lines"
  ADD CONSTRAINT "order_lines_amounts" CHECK ("quantity" > 0 AND "unit_price" >= 0 AND "total" >= 0);

ALTER TABLE "ledger_entries"
  ADD CONSTRAINT "ledger_amount_nonneg" CHECK ("amount" >= 0);

ALTER TABLE "otp_challenges"
  ADD CONSTRAINT "otp_attempts_range" CHECK ("attempts" BETWEEN 0 AND 10);

ALTER TABLE "users"
  ADD CONSTRAINT "users_phone_format" CHECK ("phone" ~ '^\+79[0-9]{9}$');

-- Одна баня не может быть занята дважды на пересекающиеся интервалы
ALTER TABLE "calendar_blocks"
  ADD CONSTRAINT "calendar_blocks_period_valid" CHECK ("ends_at" > "starts_at"),
  ADD CONSTRAINT "calendar_blocks_no_overlap"
    EXCLUDE USING gist ("bath_id" WITH =, tstzrange("starts_at", "ends_at", '[)') WITH &&);

-- Журналы только дополняются: UPDATE и DELETE запрещены на уровне базы
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'table % is append-only', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OF "recipient_id", "order_id", "kind", "amount", "idempotency_key", "created_at" OR DELETE
  ON "ledger_entries" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TRIGGER order_events_append_only
  BEFORE UPDATE OR DELETE ON "order_events"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- Пространственные индексы для поиска бань по адресу
CREATE INDEX IF NOT EXISTS "baths_delivery_zone_gix" ON "baths" USING gist ("delivery_zone");
CREATE INDEX IF NOT EXISTS "baths_base_point_gix" ON "baths" USING gist ("base_point");

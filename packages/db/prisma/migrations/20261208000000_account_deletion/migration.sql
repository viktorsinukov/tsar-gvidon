-- Удалённый аккаунт хранит обезличенный «телефон» deleted:<id> — номер освобождается для новой регистрации.
ALTER TABLE "users" DROP CONSTRAINT "users_phone_format";
ALTER TABLE "users"
  ADD CONSTRAINT "users_phone_format" CHECK (
    "phone" ~ '^\+79[0-9]{9}$'
    OR ("status" = 'deleted' AND "phone" = 'deleted:' || "id"::text)
  );

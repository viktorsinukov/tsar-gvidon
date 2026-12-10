-- Бонусы нельзя начислить «просто так» и нельзя уйти в минус (ТЗ 4.9, 9).
-- Защита на уровне базы: действует для любого кода и любого прямого запроса.

-- 1. Только известные виды проводок и правильный знак
ALTER TABLE "bonus_txs"
  ADD CONSTRAINT "bonus_txs_kind_known" CHECK ("kind" IN ('referral_welcome', 'referral_inviter', 'spend', 'refund', 'expire')),
  ADD CONSTRAINT "bonus_txs_kind_sign" CHECK (
    ("kind" IN ('referral_welcome', 'referral_inviter', 'refund') AND "amount" > 0)
    OR ("kind" IN ('spend', 'expire') AND "amount" < 0)
  ),
  -- Реферальное начисление — не больше 10 000 ₽ за раз (сейчас 1 000 ₽ по настройкам)
  ADD CONSTRAINT "bonus_txs_referral_cap" CHECK ("kind" NOT IN ('referral_welcome', 'referral_inviter') OR "amount" <= 1000000);

-- 2. Каждое начисление должно иметь основание; баланс не уходит в минус
CREATE OR REPLACE FUNCTION bonus_txs_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  balance bigint;
  o record;
  pay_bonus integer;
  refunded bigint;
BEGIN
  -- Все проводки одного пользователя — по очереди: два одновременных списания не увидят один и тот же баланс
  PERFORM pg_advisory_xact_lock(hashtextextended('bonus:' || NEW.user_id::text, 0));

  IF NEW.kind = 'referral_welcome' THEN
    IF NEW.idempotency_key <> 'ref_welcome:' || NEW.user_id::text THEN
      RAISE EXCEPTION 'bonus_guard: welcome key must be ref_welcome:<user>';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM "users" WHERE "id" = NEW.user_id AND "referred_by_id" IS NOT NULL AND "referred_by_id" <> NEW.user_id) THEN
      RAISE EXCEPTION 'bonus_guard: welcome bonus only for a referred user';
    END IF;

  ELSIF NEW.kind = 'referral_inviter' THEN
    SELECT ord."id", ord."status", ord."client_id", cl."referred_by_id" INTO o
      FROM "orders" ord JOIN "users" cl ON cl."id" = ord."client_id"
      WHERE ord."id" = NEW.order_id;
    IF o."id" IS NULL OR o."status" <> 'completed' OR o."referred_by_id" IS DISTINCT FROM NEW.user_id THEN
      RAISE EXCEPTION 'bonus_guard: inviter reward needs a completed order of the invited client';
    END IF;
    IF NEW.idempotency_key <> 'ref_inviter:' || o."client_id"::text THEN
      RAISE EXCEPTION 'bonus_guard: inviter key must be ref_inviter:<invited client>';
    END IF;

  ELSIF NEW.kind = 'refund' THEN
    SELECT ord."id", ord."client_id", ord."payment_id" INTO o FROM "orders" ord WHERE ord."id" = NEW.order_id;
    IF o."id" IS NULL OR o."client_id" <> NEW.user_id OR o."payment_id" IS NULL OR NEW.idempotency_key <> 'refund:' || o."id"::text THEN
      RAISE EXCEPTION 'bonus_guard: refund needs the client''s own paid order';
    END IF;
    SELECT p."bonus_used" INTO pay_bonus FROM "payments" p WHERE p."id" = o."payment_id";
    SELECT COALESCE(SUM(b."amount"), 0) INTO refunded
      FROM "bonus_txs" b JOIN "orders" ord ON ord."id" = b."order_id"
      WHERE b."kind" = 'refund' AND ord."payment_id" = o."payment_id";
    IF refunded + NEW.amount > COALESCE(pay_bonus, 0) THEN
      RAISE EXCEPTION 'bonus_guard: refund exceeds bonuses spent on the payment';
    END IF;

  ELSIF NEW.kind = 'spend' THEN
    IF NEW.idempotency_key NOT LIKE 'spend:%' THEN
      RAISE EXCEPTION 'bonus_guard: spend key must be spend:<order group>';
    END IF;
  END IF;

  SELECT COALESCE(SUM("amount"), 0) INTO balance FROM "bonus_txs" WHERE "user_id" = NEW.user_id;
  IF balance + NEW.amount < 0 THEN
    RAISE EXCEPTION 'bonus_guard: insufficient bonus balance';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER bonus_txs_guard
  BEFORE INSERT ON "bonus_txs"
  FOR EACH ROW EXECUTE FUNCTION bonus_txs_guard();

-- 3. TRUNCATE обходит построчные триггеры — запрещаем отдельно для денежных журналов
CREATE OR REPLACE FUNCTION forbid_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'table % cannot be truncated', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER bonus_txs_no_truncate BEFORE TRUNCATE ON "bonus_txs" FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();
CREATE TRIGGER ledger_entries_no_truncate BEFORE TRUNCATE ON "ledger_entries" FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON "audit_log" FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();

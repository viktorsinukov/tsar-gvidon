-- Бонус за согласие на рекламу (решение Виктора 11.12.2026): отдельная пустая галочка при оформлении
-- «Присылать акции и напоминания — +300 ₽ бонусами на следующий заказ». Один раз на человека, не больше 500 ₽.
-- Напоминание о повторном заказе через 11 месяцев — отметка на заказе, чтобы не слать дважды.

ALTER TABLE "orders" ADD COLUMN "repeat_reminded_at" TIMESTAMPTZ(3);

ALTER TABLE "bonus_txs"
  DROP CONSTRAINT "bonus_txs_kind_known",
  DROP CONSTRAINT "bonus_txs_kind_sign";
ALTER TABLE "bonus_txs"
  ADD CONSTRAINT "bonus_txs_kind_known" CHECK ("kind" IN ('referral_welcome', 'referral_inviter', 'ad_welcome', 'consent_bonus', 'spend', 'refund', 'expire')),
  ADD CONSTRAINT "bonus_txs_kind_sign" CHECK (
    ("kind" IN ('referral_welcome', 'referral_inviter', 'ad_welcome', 'consent_bonus', 'refund') AND "amount" > 0)
    OR ("kind" IN ('spend', 'expire') AND "amount" < 0)
  ),
  ADD CONSTRAINT "bonus_txs_consent_cap" CHECK ("kind" <> 'consent_bonus' OR "amount" <= 50000);

CREATE OR REPLACE FUNCTION bonus_txs_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  balance bigint;
  o record;
  u record;
  pay_bonus integer;
  refunded bigint;
BEGIN
  -- Все проводки одного пользователя — по очереди: два одновременных списания не увидят один и тот же баланс
  PERFORM pg_advisory_xact_lock(hashtextextended('bonus:' || NEW.user_id::text, 0));

  IF NEW.kind = 'referral_welcome' THEN
    -- С 11.12.2026 приглашённый бонус не получает: прежние начисления остаются в истории
    RAISE EXCEPTION 'bonus_guard: referral welcome bonus is no longer granted';

  ELSIF NEW.kind = 'ad_welcome' THEN
    IF NEW.idempotency_key <> 'ad_welcome:' || NEW.user_id::text THEN
      RAISE EXCEPTION 'bonus_guard: ad welcome key must be ad_welcome:<user>';
    END IF;
    SELECT usr."ad_campaign_id", usr."referred_by_id", usr."created_at", c."active" INTO u
      FROM "users" usr LEFT JOIN "ad_campaigns" c ON c."id" = usr."ad_campaign_id"
      WHERE usr."id" = NEW.user_id;
    IF u."ad_campaign_id" IS NULL OR u."active" IS NOT TRUE THEN
      RAISE EXCEPTION 'bonus_guard: ad welcome needs an active ad campaign';
    END IF;
    -- Не больше 1 000 ₽ на нового клиента: пришёл по приглашению — бонус получает пригласивший
    IF u."referred_by_id" IS NOT NULL THEN
      RAISE EXCEPTION 'bonus_guard: referred user gets no ad welcome';
    END IF;
    IF u."created_at" < now() - interval '1 day' THEN
      RAISE EXCEPTION 'bonus_guard: ad welcome only at registration';
    END IF;

  ELSIF NEW.kind = 'consent_bonus' THEN
    -- Бонус за согласие на рекламу: один раз на человека (ключ уникален) и только при действующем согласии
    IF NEW.idempotency_key <> 'consent_bonus:' || NEW.user_id::text THEN
      RAISE EXCEPTION 'bonus_guard: consent bonus key must be consent_bonus:<user>';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM "consents" c WHERE c."user_id" = NEW.user_id AND c."kind" = 'marketing' AND c."revoked_at" IS NULL) THEN
      RAISE EXCEPTION 'bonus_guard: consent bonus needs an active marketing consent';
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
    IF EXISTS (SELECT 1 FROM "bonus_txs" b WHERE b."user_id" = o."client_id" AND b."kind" IN ('ad_welcome', 'referral_welcome')) THEN
      RAISE EXCEPTION 'bonus_guard: invited client already got a welcome bonus';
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

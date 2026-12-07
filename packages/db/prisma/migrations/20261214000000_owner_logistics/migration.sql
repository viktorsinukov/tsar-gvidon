-- Доставки и маршруты, лист сборки (прототипы 5.3 и 5.4)
ALTER TABLE "partner_profiles" ADD COLUMN "tub_discount_pct" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "return_to" TEXT NOT NULL DEFAULT 'base',
  ADD COLUMN "return_address" TEXT,
  ADD CONSTRAINT "partner_profiles_tub_discount_check" CHECK ("tub_discount_pct" IN (0, 25, 50, 100)),
  ADD CONSTRAINT "partner_profiles_return_to_check" CHECK ("return_to" IN ('base', 'home'));

CREATE TABLE "owner_drivers" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone_enc" BYTEA NOT NULL,
    "phone_masked" TEXT NOT NULL,
    "on_duty" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "owner_drivers_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "owner_drivers_owner_id_idx" ON "owner_drivers"("owner_id");
ALTER TABLE "owner_drivers" ADD CONSTRAINT "owner_drivers_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "order_packing" (
    "order_id" UUID NOT NULL,
    "checked" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ready" BOOLEAN NOT NULL DEFAULT false,
    "delivery_by" TEXT NOT NULL DEFAULT 'self',
    "pickup_by" TEXT NOT NULL DEFAULT 'self',
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "order_packing_pkey" PRIMARY KEY ("order_id")
);
ALTER TABLE "order_packing" ADD CONSTRAINT "order_packing_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Реквизиты для выплат водителя (у владельца поле уже есть), шифруются на сервере
ALTER TABLE "driver_profiles" ADD COLUMN "payout_details_enc" BYTEA;

-- Подарок за отзыв: выдаётся при отзыве, тратится в следующем заказе у того же владельца
CREATE TABLE "review_gifts" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "review_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "used_order_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "review_gifts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "review_gifts_kind_check" CHECK ("kind" IN ('discount10', 'brooms'))
);
CREATE UNIQUE INDEX "review_gifts_review_id_key" ON "review_gifts"("review_id");
CREATE INDEX "review_gifts_client_id_owner_id_idx" ON "review_gifts"("client_id", "owner_id");

-- Мастер новой бани (прототип 6.1): прогрев и производитель
ALTER TABLE "baths" ADD COLUMN "heat_minutes" INTEGER, ADD COLUMN "manufacturer" TEXT, ADD COLUMN "video_chapters" TEXT[] DEFAULT ARRAY[]::TEXT[];

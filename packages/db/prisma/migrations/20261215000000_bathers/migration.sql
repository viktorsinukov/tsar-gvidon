-- Банщики: анкета, заявки к заказам бань, предложения с ценой, отзывы (прототипы 7.2 и 10.x)
CREATE TYPE "BatherRequestStatus" AS ENUM ('open', 'accepted', 'done', 'closed', 'cancelled');
CREATE TYPE "BatherOfferStatus" AS ENUM ('pending', 'accepted', 'rejected', 'withdrawn');

CREATE TABLE "bather_profiles" (
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'Банщик-пармейстер',
    "city_name" TEXT NOT NULL,
    "base_lat" DOUBLE PRECISION NOT NULL,
    "base_lng" DOUBLE PRECISION NOT NULL,
    "radius_km" INTEGER NOT NULL DEFAULT 40,
    "experience_years" INTEGER NOT NULL DEFAULT 1,
    "about" TEXT,
    "services" JSONB NOT NULL DEFAULT '[]',
    "brings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "days" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5, 6, 7]::INTEGER[],
    "from_minute" INTEGER NOT NULL DEFAULT 600,
    "to_minute" INTEGER NOT NULL DEFAULT 1320,
    "on_line" BOOLEAN NOT NULL DEFAULT true,
    "status" "VerificationStatus" NOT NULL DEFAULT 'verified',
    "payout_details_enc" BYTEA,
    "no_show_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "bather_profiles_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "bather_profiles_radius_check" CHECK ("radius_km" BETWEEN 5 AND 200)
);
CREATE INDEX "bather_profiles_status_on_line_idx" ON "bather_profiles"("status", "on_line");
ALTER TABLE "bather_profiles" ADD CONSTRAINT "bather_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "bather_requests" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "hours" INTEGER NOT NULL,
    "adults" INTEGER NOT NULL,
    "kids" INTEGER NOT NULL DEFAULT 0,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "place" TEXT NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "status" "BatherRequestStatus" NOT NULL DEFAULT 'open',
    "accepted_offer_id" UUID,
    "health_enc" BYTEA,
    "health_consent_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "bather_requests_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "bather_requests_order_id_key" ON "bather_requests"("order_id");
CREATE INDEX "bather_requests_status_at_idx" ON "bather_requests"("status", "at");
CREATE INDEX "bather_requests_client_id_idx" ON "bather_requests"("client_id");

CREATE TABLE "bather_offers" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "bather_id" UUID NOT NULL,
    "price" INTEGER NOT NULL,
    "includes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "message" TEXT,
    "status" "BatherOfferStatus" NOT NULL DEFAULT 'pending',
    "payment_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "bather_offers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bather_offers_price_check" CHECK ("price" > 0)
);
CREATE UNIQUE INDEX "bather_offers_request_id_bather_id_key" ON "bather_offers"("request_id", "bather_id");
CREATE INDEX "bather_offers_bather_id_status_idx" ON "bather_offers"("bather_id", "status");
ALTER TABLE "bather_offers" ADD CONSTRAINT "bather_offers_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "bather_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "bather_reviews" (
    "id" UUID NOT NULL,
    "offer_id" UUID NOT NULL,
    "bather_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "text" TEXT,
    "reply" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bather_reviews_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bather_reviews_rating_check" CHECK ("rating" BETWEEN 1 AND 5)
);
CREATE UNIQUE INDEX "bather_reviews_offer_id_key" ON "bather_reviews"("offer_id");
CREATE INDEX "bather_reviews_bather_id_created_at_idx" ON "bather_reviews"("bather_id", "created_at");
ALTER TABLE "bather_reviews" ADD CONSTRAINT "bather_reviews_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "bather_offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_threads" ADD COLUMN "request_id" UUID;

-- Профиль клиента (прототип 7.4): адрес по умолчанию
ALTER TABLE "users" ADD COLUMN "default_address" TEXT;

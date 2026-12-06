-- CreateEnum
CREATE TYPE "ExtraCategory" AS ENUM ('brooms', 'herbs_oils', 'textile', 'tub', 'firewood_site', 'tea');

-- AlterTable
ALTER TABLE "partner_profiles" ADD COLUMN     "offer_accepted_at" TIMESTAMPTZ(3),
ADD COLUMN     "offer_version" TEXT;

-- AlterTable
ALTER TABLE "baths" ADD COLUMN     "base_address" TEXT,
ADD COLUMN     "material" TEXT,
ADD COLUMN     "moderation_note" TEXT,
ADD COLUMN     "published_at" TIMESTAMPTZ(3),
ADD COLUMN     "rules" TEXT,
ADD COLUMN     "size_text" TEXT,
ADD COLUMN     "submitted_at" TIMESTAMPTZ(3),
ADD COLUMN     "weight_kg" INTEGER,
ADD COLUMN     "zone_radius_km" INTEGER,
ALTER COLUMN "year" DROP NOT NULL,
ALTER COLUMN "capacity" DROP NOT NULL,
ALTER COLUMN "price_day1" DROP NOT NULL,
ALTER COLUMN "price_day2" DROP NOT NULL,
ALTER COLUMN "price_day3plus" DROP NOT NULL,
ALTER COLUMN "deposit" DROP NOT NULL,
ALTER COLUMN "cleaning_fee" DROP NOT NULL;

-- CreateTable
CREATE TABLE "owner_extras" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "category" "ExtraCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "owner_extras_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "owner_extras_owner_id_active_idx" ON "owner_extras"("owner_id", "active");

-- AddForeignKey
ALTER TABLE "owner_extras" ADD CONSTRAINT "owner_extras_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Целостность: цены и размеры в разумных пределах
ALTER TABLE "owner_extras"
  ADD CONSTRAINT "owner_extras_price_range" CHECK ("price" >= 0 AND "price" <= 10000000);

ALTER TABLE "baths"
  ADD CONSTRAINT "baths_zone_radius_range" CHECK ("zone_radius_km" IS NULL OR "zone_radius_km" BETWEEN 1 AND 500),
  ADD CONSTRAINT "baths_weight_range" CHECK ("weight_kg" IS NULL OR "weight_kg" BETWEEN 50 AND 10000),
  ADD CONSTRAINT "baths_published_complete" CHECK (
    "status" <> 'published' OR ("year" IS NOT NULL AND "capacity" IS NOT NULL AND "price_day1" IS NOT NULL
      AND "deposit" IS NOT NULL AND "cleaning_fee" IS NOT NULL)
  );

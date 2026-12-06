-- CreateEnum
CREATE TYPE "VehicleKind" AS ENUM ('car', 'trailer');

-- CreateEnum
CREATE TYPE "DriveType" AS ENUM ('fwd', 'rwd', 'awd');

-- CreateEnum
CREATE TYPE "TripLeg" AS ENUM ('delivery', 'pickup');

-- CreateEnum
CREATE TYPE "TripStatus" AS ENUM ('searching', 'assigned', 'done', 'cancelled');

-- CreateEnum
CREATE TYPE "OfferStatus" AS ENUM ('pending', 'accepted', 'rejected');

-- AlterTable
ALTER TABLE "media_files" ADD COLUMN     "doc_type" TEXT,
ADD COLUMN     "vehicle_id" UUID;

-- CreateTable
CREATE TABLE "driver_profiles" (
    "user_id" UUID NOT NULL,
    "legal_form" "LegalForm" NOT NULL,
    "inn" TEXT NOT NULL,
    "city_name" TEXT NOT NULL,
    "base_lat" DOUBLE PRECISION NOT NULL,
    "base_lng" DOUBLE PRECISION NOT NULL,
    "radius_km" INTEGER NOT NULL,
    "has_be" BOOLEAN NOT NULL DEFAULT false,
    "experience_years" INTEGER NOT NULL,
    "rules_accepted_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "VerificationStatus" NOT NULL DEFAULT 'pending',
    "moderation_note" TEXT,
    "on_line" BOOLEAN NOT NULL DEFAULT false,
    "no_show_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "driver_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "vehicles" (
    "id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "kind" "VehicleKind" NOT NULL,
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "plate" TEXT NOT NULL,
    "color" TEXT,
    "vin_enc" BYTEA,
    "vin_last4" TEXT,
    "towbar" BOOLEAN NOT NULL DEFAULT false,
    "socket" BOOLEAN NOT NULL DEFAULT false,
    "max_trailer_kg" INTEGER,
    "drive" "DriveType",
    "osago_until" TIMESTAMPTZ(3),
    "osago_reminded_at" TIMESTAMPTZ(3),
    "status" "VerificationStatus" NOT NULL DEFAULT 'pending',
    "moderation_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trips" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "leg" "TripLeg" NOT NULL,
    "status" "TripStatus" NOT NULL DEFAULT 'searching',
    "amount" INTEGER NOT NULL,
    "driver_id" UUID,
    "price" INTEGER,
    "assigned_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_offers" (
    "id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "price" INTEGER NOT NULL,
    "status" "OfferStatus" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trip_offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "driver_profiles_status_on_line_idx" ON "driver_profiles"("status", "on_line");

-- CreateIndex
CREATE INDEX "vehicles_driver_id_idx" ON "vehicles"("driver_id");

-- CreateIndex
CREATE INDEX "trips_status_idx" ON "trips"("status");

-- CreateIndex
CREATE INDEX "trips_driver_id_status_idx" ON "trips"("driver_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "trips_order_id_leg_key" ON "trips"("order_id", "leg");

-- CreateIndex
CREATE UNIQUE INDEX "trip_offers_trip_id_driver_id_key" ON "trip_offers"("trip_id", "driver_id");

-- CreateIndex
CREATE INDEX "media_files_vehicle_id_idx" ON "media_files"("vehicle_id");

-- AddForeignKey
ALTER TABLE "media_files" ADD CONSTRAINT "media_files_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_profiles" ADD CONSTRAINT "driver_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_offers" ADD CONSTRAINT "trip_offers_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Целостность
ALTER TABLE "driver_profiles"
  ADD CONSTRAINT "driver_radius_range" CHECK ("radius_km" BETWEEN 5 AND 500),
  ADD CONSTRAINT "driver_experience_range" CHECK ("experience_years" BETWEEN 0 AND 70),
  ADD CONSTRAINT "driver_inn_format" CHECK ("inn" ~ '^[0-9]{12}$');

ALTER TABLE "vehicles"
  ADD CONSTRAINT "vehicles_year_range" CHECK ("year" BETWEEN 1970 AND 2100),
  ADD CONSTRAINT "vehicles_trailer_kg" CHECK ("max_trailer_kg" IS NULL OR "max_trailer_kg" BETWEEN 100 AND 10000);

ALTER TABLE "trips"
  ADD CONSTRAINT "trips_amounts" CHECK ("amount" >= 0 AND ("price" IS NULL OR "price" >= 0)),
  ADD CONSTRAINT "trips_assigned_has_driver" CHECK ("status" NOT IN ('assigned', 'done') OR ("driver_id" IS NOT NULL AND "price" IS NOT NULL));

ALTER TABLE "trip_offers"
  ADD CONSTRAINT "trip_offers_price_range" CHECK ("price" > 0 AND "price" <= 10000000);

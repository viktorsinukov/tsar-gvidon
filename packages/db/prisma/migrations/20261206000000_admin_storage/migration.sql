-- CreateEnum
CREATE TYPE "MediaStatus" AS ENUM ('ready', 'rejected', 'deleted');

-- AlterTable
ALTER TABLE "staff_members" DROP COLUMN "totp_secret_enc";

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "second_factor_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "media_files" ADD COLUMN     "height" INTEGER,
ADD COLUMN     "status" "MediaStatus" NOT NULL DEFAULT 'ready',
ADD COLUMN     "width" INTEGER;

-- CreateTable
CREATE TABLE "staff_second_factors" (
    "user_id" UUID NOT NULL,
    "secret_enc" BYTEA NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3),
    "last_used_step" BIGINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_second_factors_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE INDEX "media_files_owner_user_id_created_at_idx" ON "media_files"("owner_user_id", "created_at");

-- AddForeignKey
ALTER TABLE "staff_second_factors" ADD CONSTRAINT "staff_second_factors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Файлы: разумные пределы размеров
ALTER TABLE "media_files"
  ADD CONSTRAINT "media_files_bytes_range" CHECK ("bytes" > 0 AND "bytes" <= 524288000);

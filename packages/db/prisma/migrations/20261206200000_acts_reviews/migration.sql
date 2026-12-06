-- CreateEnum
CREATE TYPE "ActStage" AS ENUM ('handover', 'return', 'pickup');

-- CreateEnum
CREATE TYPE "ActStatus" AS ENUM ('draft', 'signed', 'disputed');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('published', 'hidden');

-- AlterTable
ALTER TABLE "media_files" ADD COLUMN     "act_id" UUID;

-- CreateTable
CREATE TABLE "acts" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "stage" "ActStage" NOT NULL,
    "status" "ActStatus" NOT NULL DEFAULT 'draft',
    "author_id" UUID NOT NULL,
    "checks" JSONB NOT NULL DEFAULT '{}',
    "notes" TEXT,
    "decision" TEXT,
    "code_hash" TEXT,
    "code_attempts" INTEGER NOT NULL DEFAULT 0,
    "code_sent_at" TIMESTAMPTZ(3),
    "signed_at" TIMESTAMPTZ(3),
    "signed_by_id" UUID,
    "auto_accepted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "acts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "bath_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "text" TEXT,
    "reply" TEXT,
    "replied_at" TIMESTAMPTZ(3),
    "status" "ReviewStatus" NOT NULL DEFAULT 'published',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "acts_status_code_sent_at_idx" ON "acts"("status", "code_sent_at");

-- CreateIndex
CREATE UNIQUE INDEX "acts_order_id_stage_key" ON "acts"("order_id", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_order_id_key" ON "reviews"("order_id");

-- CreateIndex
CREATE INDEX "reviews_bath_id_status_idx" ON "reviews"("bath_id", "status");

-- CreateIndex
CREATE INDEX "media_files_act_id_idx" ON "media_files"("act_id");

-- AddForeignKey
ALTER TABLE "media_files" ADD CONSTRAINT "media_files_act_id_fkey" FOREIGN KEY ("act_id") REFERENCES "acts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acts" ADD CONSTRAINT "acts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_bath_id_fkey" FOREIGN KEY ("bath_id") REFERENCES "baths"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Целостность
ALTER TABLE "reviews"
  ADD CONSTRAINT "reviews_rating_range" CHECK ("rating" BETWEEN 1 AND 5),
  ADD CONSTRAINT "reviews_text_len" CHECK ("text" IS NULL OR char_length("text") <= 2000),
  ADD CONSTRAINT "reviews_reply_len" CHECK ("reply" IS NULL OR char_length("reply") <= 1000);

ALTER TABLE "acts"
  ADD CONSTRAINT "acts_code_attempts_range" CHECK ("code_attempts" BETWEEN 0 AND 10),
  ADD CONSTRAINT "acts_decision_values" CHECK ("decision" IS NULL OR "decision" IN ('agree', 'cleaning', 'damage')),
  ADD CONSTRAINT "acts_notes_len" CHECK ("notes" IS NULL OR char_length("notes") <= 2000);

-- Подписанный акт не меняется: подпись, фото-отметки и решение фиксируются навсегда
CREATE OR REPLACE FUNCTION acts_freeze_signed() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'signed' THEN
    RAISE EXCEPTION 'signed act % is immutable', OLD.id;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER acts_signed_immutable
  BEFORE UPDATE OR DELETE ON "acts"
  FOR EACH ROW EXECUTE FUNCTION acts_freeze_signed();

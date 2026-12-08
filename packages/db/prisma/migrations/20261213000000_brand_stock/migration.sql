-- Фирменные допы «Царь Гвидон» (прототип 5.8)
CREATE TYPE "BrandStockStatus" AS ENUM ('processing', 'awaiting', 'arrived', 'placed', 'hidden');

CREATE TABLE "owner_brand_stock" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "item_code" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "rent" INTEGER NOT NULL,
    "status" "BrandStockStatus" NOT NULL DEFAULT 'processing',
    "arrives_on" DATE,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "owner_brand_stock_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "owner_brand_stock_qty_check" CHECK ("qty" >= 1 AND "qty" <= 99),
    CONSTRAINT "owner_brand_stock_rent_check" CHECK ("rent" >= 0)
);

CREATE UNIQUE INDEX "owner_brand_stock_owner_id_item_code_key" ON "owner_brand_stock"("owner_id", "item_code");
CREATE INDEX "owner_brand_stock_owner_id_status_idx" ON "owner_brand_stock"("owner_id", "status");

ALTER TABLE "owner_brand_stock" ADD CONSTRAINT "owner_brand_stock_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

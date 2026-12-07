-- Спрос по городам и датам: агрегаты без персональных данных.
CREATE TABLE "demand_stats" (
    "day" DATE NOT NULL,
    "city" TEXT NOT NULL,
    "wanted" DATE NOT NULL,
    "searches" INTEGER NOT NULL DEFAULT 0,
    "empty" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "demand_stats_pkey" PRIMARY KEY ("day","city","wanted")
);
CREATE INDEX "demand_stats_city_wanted_idx" ON "demand_stats"("city", "wanted");

-- Счётчики воронки по дням: без cookies и персональных данных.
CREATE TABLE "daily_metrics" (
    "day" DATE NOT NULL,
    "metric" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "daily_metrics_pkey" PRIMARY KEY ("day","metric")
);

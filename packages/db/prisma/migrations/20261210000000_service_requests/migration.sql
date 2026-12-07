-- Заявки на сертификаты и корпоративы.
CREATE TYPE "ServiceRequestKind" AS ENUM ('certificate', 'corporate');
CREATE TYPE "ServiceRequestStatus" AS ENUM ('new', 'in_work', 'done', 'rejected');

CREATE TABLE "service_requests" (
    "id" UUID NOT NULL,
    "kind" "ServiceRequestKind" NOT NULL,
    "name" TEXT NOT NULL,
    "phone_enc" BYTEA NOT NULL,
    "phone_last4" TEXT NOT NULL,
    "city" TEXT,
    "event_date" TEXT,
    "guests" INTEGER,
    "comment" TEXT,
    "status" "ServiceRequestStatus" NOT NULL DEFAULT 'new',
    "note" TEXT,
    "ip_hash" TEXT NOT NULL,
    "consent_version" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "service_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "service_requests_status_created_at_idx" ON "service_requests"("status", "created_at");
CREATE INDEX "service_requests_ip_hash_created_at_idx" ON "service_requests"("ip_hash", "created_at");

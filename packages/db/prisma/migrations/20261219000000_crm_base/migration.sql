-- CRM: пропуск из админки и сессии отдельного приложения
CREATE TABLE "crm_sso_tokens" (
  "id" UUID NOT NULL,
  "token_hash" TEXT NOT NULL,
  "user_id" UUID NOT NULL,
  "admin_session_id" UUID NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "used_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "crm_sso_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "crm_sso_tokens_token_hash_key" ON "crm_sso_tokens"("token_hash");
CREATE INDEX "crm_sso_tokens_expires_at_idx" ON "crm_sso_tokens"("expires_at");

CREATE TABLE "crm_sessions" (
  "id" UUID NOT NULL,
  "token_hash" TEXT NOT NULL,
  "user_id" UUID NOT NULL,
  "admin_session_id" UUID NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "revoked_at" TIMESTAMPTZ(3),
  "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "crm_sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "crm_sessions_token_hash_key" ON "crm_sessions"("token_hash");
CREATE INDEX "crm_sessions_user_id_idx" ON "crm_sessions"("user_id");

-- Представления для CRM: только нужные поля, без телефонов, шифрованных данных и секретов.
-- Кто сотрудник и какие у него роли (права считаются в коде по общей матрице)
CREATE VIEW "crm_staff_access_v" AS
SELECT u.id AS user_id,
       u.name,
       u.status::text AS status,
       COALESCE((SELECT array_agg(sm.role::text) FROM staff_members sm WHERE sm.user_id = u.id), ARRAY[]::text[]) AS system_roles,
       COALESCE((SELECT array_agg(DISTINCT p) FROM staff_custom_role_members m JOIN staff_custom_roles r ON r.id = m.role_id, unnest(r.permissions) AS p WHERE m.user_id = u.id), ARRAY[]::text[]) AS custom_permissions,
       COALESCE((SELECT array_agg(r.name) FROM staff_custom_role_members m JOIN staff_custom_roles r ON r.id = m.role_id WHERE m.user_id = u.id), ARRAY[]::text[]) AS custom_roles
FROM users u
WHERE EXISTS (SELECT 1 FROM staff_members sm WHERE sm.user_id = u.id)
   OR EXISTS (SELECT 1 FROM staff_custom_role_members m WHERE m.user_id = u.id);

-- Жива ли сессия админки (без токенов и устройств): CRM закрывается вместе с ней
CREATE VIEW "crm_admin_session_v" AS
SELECT s.id, s.user_id,
       (s.revoked_at IS NULL AND s.expires_at > now() AND s.second_factor_at IS NOT NULL AND s.second_factor_at > now() - interval '12 hours') AS active
FROM sessions s;

-- Заказы по дням и статусам — без клиентов и адресов
CREATE VIEW "crm_orders_daily_v" AS
SELECT (o.created_at AT TIME ZONE 'Europe/Moscow')::date AS day,
       o.status::text AS status,
       count(*)::int AS orders,
       COALESCE(sum(o.order_total), 0)::bigint AS total_kopecks
FROM orders o
GROUP BY 1, 2;

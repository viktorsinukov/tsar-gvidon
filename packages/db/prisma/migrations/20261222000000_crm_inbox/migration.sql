-- CRM этап 3: единый ящик — чат поддержки сайта и сообщения в Telegram
ALTER TABLE "chat_messages" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'site';
ALTER TABLE "chat_messages" ADD COLUMN "tg_sent_at" TIMESTAMPTZ(3);

CREATE TABLE "crm_inbox_state" (
  "thread_id" UUID NOT NULL,
  "assignee_id" UUID,
  "closed_at" TIMESTAMPTZ(3),
  "read_at" TIMESTAMPTZ(3),
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "crm_inbox_state_pkey" PRIMARY KEY ("thread_id")
);

-- Обращения в поддержку: пользователь (только имя), последнее сообщение, кто писал последним. Без телефонов.
CREATE VIEW "crm_support_threads_v" AS
SELECT t.id AS thread_id,
       m.user_id,
       u.name AS user_name,
       last.text AS last_text,
       last.created_at AS last_at,
       CASE WHEN last.author_id IS NULL THEN 'system' WHEN last.author_id = m.user_id THEN 'user' ELSE 'staff' END AS last_author,
       last.source AS last_source,
       EXISTS (SELECT 1 FROM telegram_chats tc WHERE tc.user_id = m.user_id) AS has_telegram
FROM chat_threads t
JOIN chat_members m ON m.thread_id = t.id AND m.role = 'support_user'
JOIN users u ON u.id = m.user_id
JOIN LATERAL (SELECT cm.text, cm.created_at, cm.author_id, cm.source FROM chat_messages cm WHERE cm.thread_id = t.id ORDER BY cm.created_at DESC LIMIT 1) last ON true
WHERE t.order_id IS NULL;

-- Сообщения обращений: автор — пользователь, сотрудник или система
CREATE VIEW "crm_support_messages_v" AS
SELECT cm.id, cm.thread_id, cm.author_id, cm.text, cm.source, cm.created_at,
       CASE WHEN cm.author_id IS NULL THEN 'system' WHEN cm.author_id = m.user_id THEN 'user' ELSE 'staff' END AS author_kind
FROM chat_messages cm
JOIN chat_members m ON m.thread_id = cm.thread_id AND m.role = 'support_user';

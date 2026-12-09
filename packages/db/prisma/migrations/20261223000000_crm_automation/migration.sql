-- CRM этап 4: связь контакта с пользователем сайта и автоматическое движение сделок владельцев
ALTER TABLE "crm_contacts" ADD COLUMN "site_user_id" UUID;
CREATE INDEX "crm_contacts_site_user_id_idx" ON "crm_contacts"("site_user_id");
ALTER TABLE "crm_stages" ADD COLUMN "auto_event" TEXT;

UPDATE crm_stages SET auto_event = v.ev
FROM (VALUES (4, 'registered'), (5, 'bath_moderation'), (6, 'bath_published'), (7, 'first_order'), (8, 'first_order_done')) AS v(sort, ev)
WHERE crm_stages.sort = v.sort AND crm_stages.pipeline_id = (SELECT id FROM crm_pipelines WHERE key = 'owners');

-- Поиск пользователя сайта по телефону, который CRM и так знает (из своего контакта): возвращает только id.
-- SECURITY DEFINER — CRM не получает чтения таблицы users.
CREATE FUNCTION crm_find_user_by_phone(p_phone text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM users WHERE phone = p_phone AND status = 'active'
$$;

-- Где владелец на пути к первому заказу — только флаги, без персональных данных и сумм.
CREATE FUNCTION crm_owner_progress(p_user uuid) RETURNS TABLE (registered boolean, bath_moderation boolean, bath_published boolean, first_order boolean, first_order_done boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    EXISTS (SELECT 1 FROM users u WHERE u.id = p_user),
    EXISTS (SELECT 1 FROM baths b WHERE b.owner_id = p_user AND b.status::text IN ('moderation', 'published', 'hidden', 'rejected')),
    EXISTS (SELECT 1 FROM baths b WHERE b.owner_id = p_user AND b.status::text IN ('published', 'hidden')),
    EXISTS (SELECT 1 FROM orders o JOIN baths b ON b.id = o.bath_id WHERE b.owner_id = p_user AND o.status::text IN ('confirmed', 'in_transit', 'at_client', 'pickup', 'returned', 'completed')),
    EXISTS (SELECT 1 FROM orders o JOIN baths b ON b.id = o.bath_id WHERE b.owner_id = p_user AND o.status::text = 'completed')
$$;

REVOKE ALL ON FUNCTION crm_find_user_by_phone(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION crm_owner_progress(uuid) FROM PUBLIC;

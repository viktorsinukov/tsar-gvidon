-- Права пользователя базы для CRM (gvidon_crm). Запускается после каждой выкладки миграций:
-- идемпотентно, и ничего не делает, если такого пользователя нет (локальная разработка).
-- Принцип (152-ФЗ ст. 5, ФСТЭК № 21 УПД.5): CRM видит только представления с нужными полями
-- и свои таблицы; к телефонам, шифрованным полям, сессиям, кодам входа и чтению журнала доступа нет.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gvidon_crm') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM gvidon_crm;
    GRANT USAGE ON SCHEMA public TO gvidon_crm;
    -- Только чтение: представления без персональных данных
    GRANT SELECT ON crm_staff_access_v, crm_admin_session_v, crm_orders_daily_v TO gvidon_crm;
    -- Пропуск из админки: прочитать и погасить
    GRANT SELECT, UPDATE ON crm_sso_tokens TO gvidon_crm;
    -- Свои сессии
    GRANT SELECT, INSERT, UPDATE ON crm_sessions TO gvidon_crm;
    -- Данные CRM (этап 1): воронки — только чтение (меняются миграциями), остальное — работа менеджеров
    GRANT SELECT ON crm_pipelines, crm_stages TO gvidon_crm;
    GRANT SELECT, INSERT, UPDATE ON crm_contacts, crm_deals, crm_activities, crm_tasks, crm_calls, crm_staff_phones TO gvidon_crm;
    -- Единый ящик (этап 3): обращения только через представления; ответ — вставка сообщения без чтения таблицы
    GRANT SELECT ON crm_support_threads_v, crm_support_messages_v TO gvidon_crm;
    GRANT INSERT (id, thread_id, author_id, text, filtered, source) ON chat_messages TO gvidon_crm;
    GRANT SELECT, INSERT, UPDATE ON crm_inbox_state TO gvidon_crm;
    -- Автоматизации (этап 4): поиск пользователя по уже известному телефону и флаги прогресса владельца
    GRANT EXECUTE ON FUNCTION crm_find_user_by_phone(text), crm_owner_progress(uuid) TO gvidon_crm;
    -- Журнал действий: только дописывать
    GRANT INSERT ON audit_log TO gvidon_crm;
    GRANT USAGE ON SEQUENCE audit_log_id_seq TO gvidon_crm;
  END IF;
END
$$;

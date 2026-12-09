-- Воронки по спецификации отдела продаж (агент sales, 09.12.2026). Сроки — стартовые гипотезы, пересмотреть после 20–30 сделок.
-- В источниках нет «Авито»: контакты оттуда не используем.
INSERT INTO crm_pipelines (id, key, name, sort, lost_reasons, sources) VALUES (gen_random_uuid(), 'owners', 'Владельцы бань', 1, ARRAY['Нет ответа', 'Не хочет комиссию', 'Уже хватает клиентов', 'Боится поломок и ущерба', 'Не готов возить баню', 'Не прошёл модерацию', 'Просил не беспокоить']::text[], ARRAY['Сайт: «стать партнёром»', 'Реферальная ссылка', 'Личная рекомендация', 'Сайт или соцсеть владельца', 'Профильное сообщество', 'Выставка или мероприятие', 'Реестр организаций']::text[]);
INSERT INTO crm_stages (id, pipeline_id, name, sort, kind, exit_criteria, norm_days) VALUES
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'owners'), 'Лид найден', 1, 'open', 'Источник и дата записаны, нет отметки «не беспокоить», первое касание одобрено', 2),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'owners'), 'Приглашение отправлено', 2, 'open', 'Персональное письмо или звонок; ответ получен (2 касания без ответа за 14 дней — проигрыш «Нет ответа»)', 14),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'owners'), 'Диалог по условиям', 3, 'open', 'Условия названы по правилам сервиса, владелец готов зарегистрироваться', 7),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'owners'), 'Зарегистрирован', 4, 'open', 'Вход по SMS выполнен', 7),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'owners'), 'Баня на модерации', 5, 'open', 'Баня создана, фото, цены, зона и документы загружены, отправлено на проверку', 10),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'owners'), 'Баня опубликована', 6, 'open', 'Модерация пройдена, календарь и доставка настроены', 3),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'owners'), 'Первый заказ получен', 7, 'open', 'Первый оплаченный заказ подтверждён владельцем', 45),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'owners'), 'Первый заказ выполнен', 8, 'open', 'Заказ выполнен без претензий, выплата прошла', 10);
INSERT INTO crm_pipelines (id, key, name, sort, lost_reasons, sources) VALUES (gen_random_uuid(), 'corporate', 'Корпоративные клиенты', 2, ARRAY['Дороже, чем ожидали', 'Выбрали другого поставщика', 'Мероприятие отменено', 'Нет свободных бань на дату', 'Не подошли условия оплаты или документов', 'Нет ответа после КП', 'Решили без бани']::text[], ARRAY['Форма «Корпоративы»', 'Мультизаказ на сайте', 'Входящий звонок или почта', 'Рекомендация', 'Повторное обращение', 'Партнёр: турбаза или агентство', 'Ответ на персональное письмо', 'Мероприятие']::text[]);
INSERT INTO crm_stages (id, pipeline_id, name, sort, kind, exit_criteria, norm_days) VALUES
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'corporate'), 'Заявка получена', 1, 'open', 'Есть контакт, источник и согласие; менеджер связался', 1),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'corporate'), 'Параметры уточнены', 2, 'open', 'Дата, место, число гостей, формат, бюджет, кто решает', 3),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'corporate'), 'Подбор и КП', 3, 'open', 'Бани подобраны, владельцы подтвердили дату, КП отправлено', 3),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'corporate'), 'Согласование', 4, 'open', 'Клиент принял или правки внесены, условия и залог согласованы', 10),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'corporate'), 'Счёт выставлен', 5, 'open', 'Счёт или мультизаказ создан, реквизиты получены', 3),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'corporate'), 'Оплачено', 6, 'open', 'Деньги получены, владельцы подтвердили, время и адрес зафиксированы', 7),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'corporate'), 'Проведено', 7, 'open', 'Мероприятие состоялось, документы выданы, отзыв запрошен', 5);
INSERT INTO crm_pipelines (id, key, name, sort, lost_reasons, sources) VALUES (gen_random_uuid(), 'certificates', 'Сертификаты для компаний', 3, ARRAY['Не подошла схема выдачи', 'Дорого или нужна скидка', 'Не согласованы срок или возврат', 'Не готовы платить по нашим документам', 'Выбрали другой подарок', 'Нет ответа после условий', 'Не успели к празднику']::text[], ARRAY['Форма или письмо на сайте', 'Запрос компании', 'Рекомендация', 'Партнёрское предложение', 'Повторная покупка', 'Мероприятие']::text[]);
INSERT INTO crm_stages (id, pipeline_id, name, sort, kind, exit_criteria, norm_days) VALUES
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'certificates'), 'Интерес', 1, 'open', 'Контакт и повод, согласие отмечено', 2),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'certificates'), 'Потребность понятна', 2, 'open', 'Количество, номиналы, срок, дата и способ вручения', 5),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'certificates'), 'Условия отправлены', 3, 'open', 'КП по правилам сервиса отправлено', 5),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'certificates'), 'Договор и счёт', 4, 'open', 'Договор или оферта согласованы, счёт выставлен', 14),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'certificates'), 'Оплачено и выпущено', 5, 'open', 'Деньги получены, сертификаты выпущены', 5),
  (gen_random_uuid(), (SELECT id FROM crm_pipelines WHERE key = 'certificates'), 'Активировано', 6, 'open', 'Получатели пользуются, процент активации виден', 90);

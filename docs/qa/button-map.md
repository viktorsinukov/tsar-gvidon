# Карта кнопок и сценариев

Создаётся автоматически: `pnpm --filter @gvidon/web button-map`. В CI проверяется, что у каждой кнопки есть сквозной тест (`--check`).

Всего кнопок: **112**, нажимаются в тестах: **106**, исключения с причиной: **6**, без теста: **0**.

| Экран | Кнопка | Что делает | Тест |
|---|---|---|---|
| /account | {LABELS[r]??r} | обработчик switchRole | buttons.spec.ts |
| /account | Выйти | обработчик logout | auth.spec.ts |
| /account/notifications | Сохранить настройки | отправка формы | notify.spec.ts |
| /account/orders/[id] | Да, отменить | обработчик cancel | booking.spec.ts |
| /account/orders/[id] | Нет | — | telegram.spec.ts |
| /account/orders/[id] | Отменить заказ | — | booking.spec.ts |
| /admin/2fa | {submitLabel} | отправка формы | admin.spec.ts |
| /admin/drivers | {approveLabel} | — | driver.spec.ts |
| /admin/drivers | Вернуть | — | rental.spec.ts |
| /admin/drivers | Заблокировать | — | buttons.spec.ts |
| /admin/leads | … показать | — | leads.spec.ts, requests.spec.ts |
| /admin/leads | Найти | отправка формы | booking.spec.ts, buttons.spec.ts, content.spec.ts, driver.spec.ts, requests.spec.ts |
| /admin/moderation/[id] | Опубликовать | обработчик decide | owner.spec.ts |
| /admin/moderation/[id] | Отклонить | обработчик decide | buttons.spec.ts, owner.spec.ts |
| /admin/payouts | Отметить выплаченной | — | money.spec.ts |
| /admin/payouts | Сформировать реестр | — | money.spec.ts |
| /admin/requests | … показать | — | leads.spec.ts, requests.spec.ts |
| /admin/reviews | Вернуть / Скрыть | — | owner.spec.ts, rental.spec.ts |
| /baths/[id] | {c.name} | открыть / переключить на экране | booking.spec.ts, cart.spec.ts, driver.spec.ts |
| /baths/[id] | {fmt(v)} | открыть / переключить на экране | cart.spec.ts |
| /baths/[id] | {t.label} | открыть / переключить на экране | cart.spec.ts |
| /baths/[id] | ✓ В корзине — убрать / Заказать · … | обработчик toggleAlso | cart.spec.ts |
| /baths/[id] | ✓ Заявка добавлена — отменить / Оставить заявку на банщика | открыть / переключить на экране | cart.spec.ts |
| /baths/[id] | Добавить … | — | booking.spec.ts, buttons.spec.ts, cart.spec.ts, driver.spec.ts, owner.spec.ts |
| /baths/[id] | Добавить … | открыть / переключить на экране | booking.spec.ts, buttons.spec.ts, cart.spec.ts, driver.spec.ts, owner.spec.ts |
| /baths/[id] | Посчитать с доставкой | отправка формы | cart.spec.ts |
| /baths/[id] | Убрать … | — | buttons.spec.ts, cart.spec.ts |
| /baths/[id] | Убрать … | открыть / переключить на экране | buttons.spec.ts, cart.spec.ts |
| /become-driver | Стать водителем | отправка формы | driver.spec.ts |
| /become-owner | Подключиться | отправка формы | owner.spec.ts |
| /checkout | {name} | открыть / переключить на экране | booking.spec.ts |
| /checkout | 🎁 Списать бонусы — на балансе · бонусы за друзей, вывести нельзя — только оплатить заказ | открыть / переключить на экране | booking.spec.ts |
| /checkout | Дальше — оплата / Дальше — вход по SMS | — | booking.spec.ts, cart.spec.ts |
| /checkout | Оплатить | обработчик submit | booking.spec.ts, cart.spec.ts |
| /login | Изменить номер | — | buttons.spec.ts |
| /login | Повторно через … с / Отправить код ещё раз | — | auth.spec.ts, buttons.spec.ts |
| /login | Получить код / Войти | отправка формы | auth.spec.ts, buttons.spec.ts, content.spec.ts, security.spec.ts |
| /owner/baths | + Добавить баню | — | buttons.spec.ts, owner.spec.ts |
| /owner/baths | Отмена | — | buttons.spec.ts |
| /owner/baths | Создать черновик | отправка формы | buttons.spec.ts, owner.spec.ts |
| /owner/baths/[id] | {s.label} | открыть / переключить на экране | buttons.spec.ts, owner.spec.ts |
| /owner/baths/[id] | Отправить на модерацию | обработчик submit | owner.spec.ts |
| /owner/baths/[id] | Сохранить | отправка формы | ical.spec.ts, notify.spec.ts, owner.spec.ts |
| /owner/baths/[id] | Удалить фото | обработчик remove | buttons.spec.ts |
| /owner/calendar | Добавить | отправка формы | booking.spec.ts, buttons.spec.ts, cart.spec.ts, driver.spec.ts, owner.spec.ts |
| /owner/calendar | Предыдущий месяц | обработчик shift | buttons.spec.ts |
| /owner/calendar | Следующий месяц | обработчик shift | buttons.spec.ts |
| /owner/calendar | Снять | — | owner.spec.ts |
| /owner/extras | Добавить доп | отправка формы | owner.spec.ts |
| /owner/extras | Скрыть / Показать | — | buttons.spec.ts, money.spec.ts, owner.spec.ts, rental.spec.ts |
| /owner/extras | Удалить | — | account.spec.ts, buttons.spec.ts |
| /owner/orders/[id] | Отклонить | открыть / переключить на экране | buttons.spec.ts, owner.spec.ts |
| /owner/orders/[id] | Отклонить заявку | обработчик act | buttons.spec.ts |
| /owner/orders/[id] | Принять | обработчик act | booking.spec.ts, driver.spec.ts |
| /owner/reviews | Ответить | отправка формы | rental.spec.ts |
| /owner/services | Оставить заявку | — | cart.spec.ts, money.spec.ts |
| /owner/services | Отключить / Подключить …: … | — | demand.spec.ts, ical.spec.ts, money.spec.ts, owner.spec.ts, telegram.spec.ts |
| /owner/services | Перейти на « » Приоритет / Старт | — | money.spec.ts |
| /owner/services | Поднять: … | — | money.spec.ts |
| /search | Показать | отправка формы | buttons.spec.ts, money.spec.ts, owner.spec.ts |
| компонент account/DeleteAccount.tsx | Удалить аккаунт | — | account.spec.ts |
| компонент account/DeleteAccount.tsx | Удалить навсегда | — | account.spec.ts |
| компонент account/PushToggle.tsx | Включить уведомления | — | push.spec.ts |
| компонент account/PushToggle.tsx | Выключить уведомления | — | Нужен push-сервис браузера; отписка проверяется через API в push.spec |
| компонент CookieConsent.tsx | Разрешить аналитику | обработчик save | buttons.spec.ts |
| компонент CookieConsent.tsx | Только необходимые | обработчик save | rental.spec.ts |
| компонент drivers/FeedActions.tsx | Взять | — | breach.spec.ts, driver.spec.ts |
| компонент drivers/FeedActions.tsx | Отправить | — | booking.spec.ts, buttons.spec.ts, driver.spec.ts, owner.spec.ts, rental.spec.ts, requests.spec.ts |
| компонент drivers/FeedActions.tsx | Предложить цену | — | driver.spec.ts |
| компонент drivers/LogisticsPanel.tsx | Найти водителя портала | — | buttons.spec.ts, driver.spec.ts |
| компонент drivers/LogisticsPanel.tsx | Отклонить | — | buttons.spec.ts, owner.spec.ts |
| компонент drivers/LogisticsPanel.tsx | Повезу сам | — | buttons.spec.ts |
| компонент drivers/LogisticsPanel.tsx | Принять | — | booking.spec.ts, driver.spec.ts |
| компонент drivers/ProfileForm.tsx | Сохранить | отправка формы | ical.spec.ts, notify.spec.ts, owner.spec.ts |
| компонент drivers/VehicleForm.tsx | Добавить | отправка формы | booking.spec.ts, buttons.spec.ts, cart.spec.ts, driver.spec.ts, owner.spec.ts |
| компонент drivers/VehicleForm.tsx | Обновить | отправка формы | buttons.spec.ts |
| компонент money/PayoutsView.tsx | Показать | отправка формы | buttons.spec.ts, money.spec.ts, owner.spec.ts |
| компонент orders/ActsPanel.tsx | Выехал к клиенту | — | driver.spec.ts, rental.spec.ts |
| компонент orders/ActsPanel.tsx | Не согласен | — | rental.spec.ts |
| компонент orders/ActsPanel.tsx | Оспорить акт | — | rental.spec.ts |
| компонент orders/ActsPanel.tsx | Отправить код ещё раз | — | buttons.spec.ts |
| компонент orders/ActsPanel.tsx | Подписать акт | — | rental.spec.ts |
| компонент orders/ActsPanel.tsx | Сдать баню / Отправить клиенту на подпись | отправка формы | driver.spec.ts, rental.spec.ts |
| компонент orders/BreachActions.tsx | Баню не привезли | — | breach.spec.ts |
| компонент orders/BreachActions.tsx | Забронировать замену | — | breach.spec.ts |
| компонент orders/BreachActions.tsx | Не отказываться | — | buttons.spec.ts |
| компонент orders/BreachActions.tsx | Отказаться | — | breach.spec.ts, buttons.spec.ts |
| компонент orders/BreachActions.tsx | Отказаться и принять штраф | — | breach.spec.ts |
| компонент orders/BreachActions.tsx | Отказаться от заказа | — | breach.spec.ts, buttons.spec.ts |
| компонент orders/BreachActions.tsx | Отказаться от рейса | — | breach.spec.ts |
| компонент orders/Chat.tsx | Отправить | отправка формы | booking.spec.ts, buttons.spec.ts, driver.spec.ts, owner.spec.ts, rental.spec.ts, requests.spec.ts |
| компонент orders/ReviewForm.tsx | … из 5 | открыть / переключить на экране | rental.spec.ts |
| компонент orders/ReviewForm.tsx | Оставить отзыв | отправка формы | rental.spec.ts |
| компонент owner/IcalPanel.tsx | Подключить / Сохранить | отправка формы | demand.spec.ts, ical.spec.ts, money.spec.ts, notify.spec.ts, owner.spec.ts, telegram.spec.ts |
| компонент owner/IcalPanel.tsx | Скопировано / Копировать | — | Буфер обмена; ссылка проверяется по тексту |
| компонент owner/TelegramCard.tsx | Отключить | — | demand.spec.ts, money.spec.ts |
| компонент owner/TelegramCard.tsx | Подключить Telegram | — | telegram.spec.ts |
| компонент referral/CopyButton.tsx | Скопировано / Копировать | — | Буфер обмена; ссылка проверяется по тексту |
| компонент referral/QrMaterials.tsx | {k.title} | открыть / переключить на экране | qr.spec.ts |
| компонент referral/QrMaterials.tsx | Распечатать | печать | Печать системным диалогом; макеты проверяются в qr.spec |
| компонент referral/QrMaterials.tsx | Скачать PNG | обработчик downloadStory | qr.spec.ts |
| компонент RequestForm.tsx | Отправить заявку | отправка формы | requests.spec.ts |
| компонент search/HeroSearch.tsx | {c.name} | обработчик pick | booking.spec.ts, cart.spec.ts, driver.spec.ts |
| компонент search/HeroSearch.tsx | Найти баню | отправка формы | booking.spec.ts, content.spec.ts, requests.spec.ts |
| компонент search/HeroSearch.tsx | Определить моё местоположение | — | Геолокация браузера — в безголовом браузере недоступна; адрес вводится вручную в тестах |
| компонент search/HeroSearch.tsx | С доставкой | открыть / переключить на экране | content.spec.ts |
| компонент search/HeroSearch.tsx | Самовывоз | открыть / переключить на экране | content.spec.ts |
| компонент search/SearchForm.tsx | {c.name} | обработчик pick | booking.spec.ts, cart.spec.ts, driver.spec.ts |
| компонент search/SearchForm.tsx | Найти баню | отправка формы | booking.spec.ts, content.spec.ts, requests.spec.ts |
| компонент search/SearchForm.tsx | Определить моё местоположение | — | Геолокация браузера — в безголовом браузере недоступна; адрес вводится вручную в тестах |
| компонент search/SearchTopBar.tsx | {c.name} | открыть / переключить на экране | booking.spec.ts, cart.spec.ts, driver.spec.ts |
| компонент search/SearchTopBar.tsx | Найти | отправка формы | booking.spec.ts, buttons.spec.ts, content.spec.ts, driver.spec.ts, requests.spec.ts |

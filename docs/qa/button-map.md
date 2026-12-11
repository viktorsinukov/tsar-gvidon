# Карта кнопок и сценариев

Создаётся автоматически: `pnpm --filter @gvidon/web button-map`. В CI проверяется, что у каждой кнопки есть сквозной тест (`--check`).

Всего кнопок: **231**, нажимаются в тестах: **224**, исключения с причиной: **7**, без теста: **0**.

| Экран | Кнопка | Что делает | Тест |
|---|---|---|---|
| /account | {LABELS[r]??r} | обработчик switchRole | buttons.spec.ts, crm-auto.spec.ts |
| /account | Выйти | обработчик logout | auth.spec.ts, crm.spec.ts |
| /account | Сохранить профиль | отправка формы | bather.spec.ts, marketing.spec.ts |
| /account/bather | Выбрать и оплатить: … | открыть / переключить на экране | bather.spec.ts |
| /account/bather | Изменить анкету | открыть / переключить на экране | bather.spec.ts |
| /account/bather | Мастеру … из 5 | открыть / переключить на экране | bather.spec.ts |
| /account/bather | Написать мастеру: … | обработчик chat | bather.spec.ts |
| /account/bather | Написать мастеру: … | обработчик chat | bather.spec.ts |
| /account/bather | Оплатить | — | bather.spec.ts, booking.spec.ts, cart.spec.ts, certificates.spec.ts, owner-brand.spec.ts, payments.spec.ts |
| /account/bather | Оставить отзыв мастеру | — | bather.spec.ts |
| /account/bather | Отклонить: … | обработчик act | bather.spec.ts |
| /account/bather | Отмена | — | bather.spec.ts, buttons.spec.ts, money.spec.ts, owner-brand.spec.ts |
| /account/bather | Отменить выбор | POST /api/account/bather/requests/:id/cancel | bather.spec.ts |
| /account/bather | Сохранить анкету | — | bather.spec.ts |
| /account/certificates | Вернуть деньги | открыть / переключить на экране | certificates.spec.ts |
| /account/certificates | Да, вернуть | — | certificates.spec.ts |
| /account/certificates | Изменить номер | открыть / переключить на экране | buttons.spec.ts, certificates.spec.ts |
| /account/certificates | Нет | открыть / переключить на экране | telegram.spec.ts |
| /account/certificates | Подтвердить / Активировать | отправка формы | admin.spec.ts, certificates.spec.ts, money.spec.ts, owner-home.spec.ts |
| /account/certificates | Сохранить номер | отправка формы | certificates.spec.ts |
| /account/notifications | Сохранить настройки | отправка формы | notify.spec.ts |
| /account/orders/[id] | ✓ Попросили владельца в чате | — | bather.spec.ts |
| /account/orders/[id] | Да, отменить | обработчик cancel | booking.spec.ts, certificates.spec.ts |
| /account/orders/[id] | Нет | — | telegram.spec.ts |
| /account/orders/[id] | Отменить заказ | — | booking.spec.ts, certificates.spec.ts |
| /account/orders/[id] | Смотреть | открыть / переключить на экране | bather.spec.ts |
| /admin/2fa | {submitLabel} | отправка формы | admin.spec.ts, certificates.spec.ts, money.spec.ts, owner-home.spec.ts |
| /admin/ads | Выключить: … / Включить: … | обработчик toggle | ads.spec.ts |
| /admin/ads | Создать ссылку | отправка формы | ads.spec.ts |
| /admin/brand | Доставлено на стоянку | обработчик send | owner-brand.spec.ts |
| /admin/brand | Назначить поставку | обработчик send | owner-brand.spec.ts |
| /admin/course | Сохранить: | отправка формы | course.spec.ts |
| /admin/drivers | {approveLabel} | — | driver.spec.ts |
| /admin/drivers | Вернуть | — | certificates.spec.ts, rental.spec.ts |
| /admin/drivers | Заблокировать | — | buttons.spec.ts |
| /admin/leads | … показать | — | leads.spec.ts, requests.spec.ts |
| /admin/leads | Найти | отправка формы | booking.spec.ts, buttons.spec.ts, content.spec.ts, driver.spec.ts, hydration.spec.ts, requests.spec.ts, site-header.spec.ts |
| /admin/moderation/[id] | Опубликовать | обработчик decide | owner.spec.ts |
| /admin/moderation/[id] | Отклонить | обработчик decide | bather.spec.ts, buttons.spec.ts, owner-brand.spec.ts, owner.spec.ts |
| /admin/payouts | Отметить выплаченной | — | money.spec.ts |
| /admin/payouts | Сформировать реестр | — | money.spec.ts |
| /admin/requests | … показать | — | leads.spec.ts, requests.spec.ts |
| /admin/reviews | Вернуть / Скрыть | — | certificates.spec.ts, owner-brand.spec.ts, owner.spec.ts, rental.spec.ts |
| /admin/roles | {r.name} | — | rbac.spec.ts |
| /admin/roles | + Новая роль | открыть / переключить на экране | rbac.spec.ts |
| /admin/roles | Отмена | — | bather.spec.ts, buttons.spec.ts, money.spec.ts, owner-brand.spec.ts |
| /admin/roles | Сохранить | — | bather.spec.ts, certificates.spec.ts, course.spec.ts, crm-calls.spec.ts, ical.spec.ts, marketing.spec.ts, notify.spec.ts, owner-brand.spec.ts, owner-logistics.spec.ts, owner.spec.ts |
| /admin/roles | Сохранить роль | — | rbac.spec.ts |
| /admin/roles | Удалить роль … | — | rbac.spec.ts |
| /baths/[id] | {c.name} | открыть / переключить на экране | booking.spec.ts, cart.spec.ts, driver.spec.ts, owner-brand.spec.ts |
| /baths/[id] | {fmt(v)} | открыть / переключить на экране | bather.spec.ts, cart.spec.ts, owner.spec.ts |
| /baths/[id] | {t.label} | открыть / переключить на экране | bather.spec.ts, cart.spec.ts, owner-brand.spec.ts |
| /baths/[id] | ✓ В корзине — убрать / Заказать · … | обработчик toggleAlso | cart.spec.ts |
| /baths/[id] | ✓ Заявка добавлена — отменить / Оставить заявку на банщика | открыть / переключить на экране | cart.spec.ts |
| /baths/[id] | Добавить … | — | booking.spec.ts, buttons.spec.ts, cart.spec.ts, driver.spec.ts, owner-brand.spec.ts, owner-logistics.spec.ts, owner.spec.ts |
| /baths/[id] | Добавить … | открыть / переключить на экране | booking.spec.ts, buttons.spec.ts, cart.spec.ts, driver.spec.ts, owner-brand.spec.ts, owner-logistics.spec.ts, owner.spec.ts |
| /baths/[id] | Добавить … | открыть / переключить на экране | booking.spec.ts, buttons.spec.ts, cart.spec.ts, driver.spec.ts, owner-brand.spec.ts, owner-logistics.spec.ts, owner.spec.ts |
| /baths/[id] | Посчитать с доставкой | отправка формы | cart.spec.ts, owner-brand.spec.ts |
| /baths/[id] | Убрать … | — | buttons.spec.ts, cart.spec.ts, owner-brand.spec.ts |
| /baths/[id] | Убрать … | открыть / переключить на экране | buttons.spec.ts, cart.spec.ts, owner-brand.spec.ts |
| /baths/[id] | Убрать … | открыть / переключить на экране | buttons.spec.ts, cart.spec.ts, owner-brand.spec.ts |
| /become-bather | Стать банщиком | отправка формы | bather.spec.ts |
| /become-driver | Стать водителем | отправка формы | driver.spec.ts |
| /become-owner | Подключиться | отправка формы | owner.spec.ts |
| /checkout | {name} | открыть / переключить на экране | booking.spec.ts |
| /checkout | 🎁 Списать бонусы — на балансе · бонусы за друзей, вывести нельзя — только оплатить заказ | открыть / переключить на экране | booking.spec.ts |
| /checkout | Дальше — оплата / Дальше — вход по SMS | — | booking.spec.ts, cart.spec.ts, owner-brand.spec.ts |
| /checkout | Оплатить | обработчик submit | bather.spec.ts, booking.spec.ts, cart.spec.ts, certificates.spec.ts, owner-brand.spec.ts, payments.spec.ts |
| /login | Изменить номер | — | buttons.spec.ts, certificates.spec.ts |
| /login | Повторно через … с / Отправить код ещё раз | — | auth.spec.ts, buttons.spec.ts |
| /login | Получить код / Войти | отправка формы | auth.spec.ts, buttons.spec.ts, certificates.spec.ts, content.spec.ts, hydration.spec.ts, security.spec.ts, site-header.spec.ts |
| /master | + Добавить услугу | открыть / переключить на экране | bather.spec.ts |
| /master | День … | открыть / переключить на экране | bather.spec.ts |
| /master | Сохранить анкету | — | bather.spec.ts |
| /master/jobs | Ответить | открыть / переключить на экране | bather.spec.ts, rental.spec.ts |
| /master/jobs | Отправить ответ | отправка формы | bather.spec.ts, rental.spec.ts |
| /master/requests | Задать вопрос клиенту | — | bather.spec.ts |
| /master/requests | Не интересно | — | bather.spec.ts |
| /master/requests | Обновить предложение · … / Отправить предложение · … | отправка формы | bather.spec.ts |
| /master/requests | Отозвать предложение | — | bather.spec.ts |
| /master/requests | Цена: больше | — | bather.spec.ts |
| /master/requests | Цена: меньше | — | bather.spec.ts |
| /owner/baths | + Добавить баню | — | buttons.spec.ts, owner.spec.ts |
| /owner/baths | Отмена | — | bather.spec.ts, buttons.spec.ts, money.spec.ts, owner-brand.spec.ts |
| /owner/baths | Создать черновик | отправка формы | buttons.spec.ts, owner.spec.ts |
| /owner/baths/[id] | …: больше | обработчик onChange | owner.spec.ts |
| /owner/baths/[id] | …: меньше | обработчик onChange | owner.spec.ts |
| /owner/baths/[id] | {{display:"flex",flexDirection:"column",gap:"2px"}} | обработчик onChange | owner.spec.ts |
| /owner/baths/[id] | {c.name} | открыть / переключить на экране | booking.spec.ts, cart.spec.ts, driver.spec.ts, owner-brand.spec.ts |
| /owner/baths/[id] | {t} | открыть / переключить на экране | owner.spec.ts, rental.spec.ts |
| /owner/baths/[id] | ← Назад | — | owner.spec.ts |
| /owner/baths/[id] | ← Назад | — | owner.spec.ts |
| /owner/baths/[id] | ← Назад | — | owner.spec.ts |
| /owner/baths/[id] | + Добавить позицию | открыть / переключить на экране | owner.spec.ts |
| /owner/baths/[id] | Дальше — комплект и допы → | обработчик go | owner.spec.ts |
| /owner/baths/[id] | Дальше — правила и видео → | обработчик go | owner.spec.ts |
| /owner/baths/[id] | Дальше — что внутри → | обработчик go | owner.spec.ts |
| /owner/baths/[id] | Минимум … ч | открыть / переключить на экране | owner.spec.ts |
| /owner/baths/[id] | Отключить / Подключить …: Показ допов в выдаче | POST /api/owner/services | demand.spec.ts, ical.spec.ts, money.spec.ts, owner.spec.ts, staff-telegram.spec.ts, telegram.spec.ts |
| /owner/baths/[id] | Отправить на проверку | обработчик submit | owner.spec.ts |
| /owner/baths/[id] | Свернуть каталог / Показать все … допов из каталога → | открыть / переключить на экране | owner.spec.ts |
| /owner/baths/[id] | Сохранить правила | обработчик saveStep | owner-brand.spec.ts |
| /owner/baths/[id] | Сохранить черновик | — | owner.spec.ts |
| /owner/baths/[id] | Удалить фото | обработчик remove | buttons.spec.ts |
| /owner/baths/[id] | шаг | обработчик go | owner.spec.ts |
| /owner/baths/[id] | Шаг …: … | обработчик go | buttons.spec.ts, owner.spec.ts |
| /owner/brand | {c.label} | открыть / переключить на экране | owner-brand.spec.ts |
| /owner/brand | Докупить: … | открыть / переключить на экране | owner-brand.spec.ts |
| /owner/brand | Купить · | открыть / переключить на экране | owner-brand.spec.ts |
| /owner/brand | Оплатить | обработчик send | bather.spec.ts, booking.spec.ts, cart.spec.ts, certificates.spec.ts, owner-brand.spec.ts, payments.spec.ts |
| /owner/brand | Отмена | открыть / переключить на экране | bather.spec.ts, buttons.spec.ts, money.spec.ts, owner-brand.spec.ts |
| /owner/brand | Разместить для клиента: … | обработчик send | owner-brand.spec.ts |
| /owner/brand | Скрыть от клиентов: … | обработчик send | owner-brand.spec.ts |
| /owner/calendar | Добавить | отправка формы | booking.spec.ts, buttons.spec.ts, cart.spec.ts, driver.spec.ts, owner-brand.spec.ts, owner-logistics.spec.ts, owner.spec.ts |
| /owner/calendar | Отметить «занято» | открыть / переключить на экране | owner.spec.ts |
| /owner/calendar | Предыдущий месяц | обработчик shift | buttons.spec.ts, driver.spec.ts |
| /owner/calendar | Следующий месяц | обработчик shift | buttons.spec.ts, driver.spec.ts |
| /owner/calendar | Снять | обработчик remove | owner.spec.ts |
| /owner/delivery | {c.name} | открыть / переключить на экране | booking.spec.ts, cart.spec.ts, driver.spec.ts, owner-brand.spec.ts |
| /owner/delivery | {l} | обработчик set | owner-logistics.spec.ts |
| /owner/delivery | {l} | обработчик set | owner-logistics.spec.ts |
| /owner/delivery | {label} | открыть / переключить на экране | owner-logistics.spec.ts |
| /owner/delivery | + Добавить своего водителя | открыть / переключить на экране | owner-logistics.spec.ts |
| /owner/delivery | ✎ Своя зона | обработчик set | owner-logistics.spec.ts |
| /owner/delivery | Бесплатных км больше | обработчик set | owner-logistics.spec.ts |
| /owner/delivery | Бесплатных км меньше | обработчик set | owner-logistics.spec.ts |
| /owner/delivery | км | открыть / переключить на экране | owner-logistics.spec.ts |
| /owner/delivery | км | обработчик set | owner-logistics.spec.ts |
| /owner/delivery | На линии / Выходной …: … | обработчик patch | bather.spec.ts, driver.spec.ts, owner-logistics.spec.ts |
| /owner/delivery | Сохранить водителя | отправка формы | owner-logistics.spec.ts |
| /owner/delivery | Сохранить тариф и зону | — | owner-logistics.spec.ts |
| /owner/delivery | Удалить водителя: … | обработчик patch | owner-logistics.spec.ts |
| /owner/delivery | Цена за км больше | обработчик set | owner-logistics.spec.ts |
| /owner/delivery | Цена за км меньше | обработчик set | owner-logistics.spec.ts |
| /owner/extras | Добавить доп | отправка формы | owner.spec.ts |
| /owner/extras | Скрыть / Показать | — | buttons.spec.ts, crm-tasks.spec.ts, money.spec.ts, owner-brand.spec.ts, owner.spec.ts, rental.spec.ts |
| /owner/extras | Удалить | — | account.spec.ts, buttons.spec.ts, owner-logistics.spec.ts |
| /owner/orders | ✓ Собрано — готово к отправке / Всё собрано — отметить готовым / Собрано … из … | открыть / переключить на экране | owner-logistics.spec.ts |
| /owner/orders | Отметить всё | открыть / переключить на экране | owner-logistics.spec.ts |
| /owner/orders | Распечатать лист сборки | печать | Печать системным диалогом; макеты проверяются в qr.spec |
| /owner/orders | Свернуть / Раскрыть … заказ … | открыть / переключить на экране | bather.spec.ts, buttons.spec.ts, owner-logistics.spec.ts, owner.spec.ts |
| /owner/orders/[id] | Отклонить | открыть / переключить на экране | bather.spec.ts, buttons.spec.ts, owner-brand.spec.ts, owner.spec.ts |
| /owner/orders/[id] | Отклонить заявку | обработчик act | buttons.spec.ts, owner-brand.spec.ts |
| /owner/orders/[id] | Принять | обработчик act | booking.spec.ts, driver.spec.ts |
| /owner/reviews | {v} | обработчик set | owner.spec.ts, rental.spec.ts |
| /owner/reviews | изменить | открыть / переключить на экране | rental.spec.ts |
| /owner/reviews | Ответить | открыть / переключить на экране | bather.spec.ts, rental.spec.ts |
| /owner/reviews | Отправить ответ | отправка формы | bather.spec.ts, rental.spec.ts |
| /owner/reviews | Подарок за отзыв | обработчик set | rental.spec.ts |
| /owner/services | Отключить / Подключить …: … | обработчик run | demand.spec.ts, ical.spec.ts, money.spec.ts, owner.spec.ts, staff-telegram.spec.ts, telegram.spec.ts |
| /owner/services | Отмена | — | bather.spec.ts, buttons.spec.ts, money.spec.ts, owner-brand.spec.ts |
| /owner/services | Подать заявку на бренд / Перейти на этот тариф | открыть / переключить на экране | money.spec.ts |
| /owner/services | Поднять: … | — | money.spec.ts |
| /owner/services | Подтвердить | — | admin.spec.ts, certificates.spec.ts, money.spec.ts, owner-home.spec.ts |
| /owner/services | Текущий тариф | — | money.spec.ts |
| /pay/sandbox/[id] | Оплатить (тестовая карта) | обработчик go | payments.spec.ts |
| /pay/sandbox/[id] | Отказаться от оплаты | обработчик go | payments.spec.ts |
| /search | Показать | отправка формы | buttons.spec.ts, crm-tasks.spec.ts, money.spec.ts, owner.spec.ts |
| /sertifikaty | {rub(v)} | обработчик set | certificates.spec.ts |
| /sertifikaty | В день праздника | обработчик set | certificates.spec.ts |
| /sertifikaty | Мне — вручу сам | обработчик set | certificates.spec.ts |
| /sertifikaty | На почту получателя | обработчик set | certificates.spec.ts |
| /sertifikaty | Оплатить … / Войти и оплатить … | отправка формы | bather.spec.ts, booking.spec.ts, cart.spec.ts, certificates.spec.ts, owner-brand.spec.ts, payments.spec.ts |
| /sertifikaty | Сразу после оплаты | обработчик set | certificates.spec.ts |
| /sertifikaty | Увеличить сумму | обработчик set | certificates.spec.ts |
| /sertifikaty | Уменьшить сумму | обработчик set | certificates.spec.ts |
| компонент account/DeleteAccount.tsx | Удалить аккаунт | — | account.spec.ts |
| компонент account/DeleteAccount.tsx | Удалить навсегда | — | account.spec.ts |
| компонент account/PushToggle.tsx | Включить уведомления | — | push.spec.ts |
| компонент account/PushToggle.tsx | Выключить уведомления | — | Нужен push-сервис браузера; отписка проверяется через API в push.spec |
| компонент bather/OnlineToggle.tsx | На линии · принимаю заявки | PATCH /api/bather/profile | bather.spec.ts |
| компонент chat/ChatsView.tsx | Отправить | отправка формы | bather.spec.ts, booking.spec.ts, buttons.spec.ts, driver.spec.ts, owner.spec.ts, rental.spec.ts, requests.spec.ts |
| компонент CookieConsent.tsx | Разрешить аналитику | обработчик save | buttons.spec.ts |
| компонент CookieConsent.tsx | Только необходимые | обработчик save | rental.spec.ts |
| компонент drivers/FeedActions.tsx | Взять | — | breach.spec.ts, driver.spec.ts |
| компонент drivers/FeedActions.tsx | Отправить | — | bather.spec.ts, booking.spec.ts, buttons.spec.ts, driver.spec.ts, owner.spec.ts, rental.spec.ts, requests.spec.ts |
| компонент drivers/FeedActions.tsx | Предложить цену | — | driver.spec.ts |
| компонент drivers/LogisticsPanel.tsx | Найти водителя портала | — | buttons.spec.ts, driver.spec.ts |
| компонент drivers/LogisticsPanel.tsx | Отклонить | — | bather.spec.ts, buttons.spec.ts, owner-brand.spec.ts, owner.spec.ts |
| компонент drivers/LogisticsPanel.tsx | Повезу сам | — | buttons.spec.ts |
| компонент drivers/LogisticsPanel.tsx | Принять | — | booking.spec.ts, driver.spec.ts |
| компонент drivers/ProfileForm.tsx | Сохранить | отправка формы | bather.spec.ts, certificates.spec.ts, course.spec.ts, crm-calls.spec.ts, ical.spec.ts, marketing.spec.ts, notify.spec.ts, owner-brand.spec.ts, owner-logistics.spec.ts, owner.spec.ts |
| компонент drivers/VehicleForm.tsx | Добавить | отправка формы | booking.spec.ts, buttons.spec.ts, cart.spec.ts, driver.spec.ts, owner-brand.spec.ts, owner-logistics.spec.ts, owner.spec.ts |
| компонент drivers/VehicleForm.tsx | Обновить | отправка формы | bather.spec.ts, buttons.spec.ts |
| компонент map/OsmMap.tsx | … … рядом — приблизить | обработчик zoomTo | map.spec.ts |
| компонент map/OsmMap.tsx | Отдалить карту | обработчик zoom | map.spec.ts |
| компонент map/OsmMap.tsx | Приблизить карту | обработчик zoom | map.spec.ts |
| компонент money/PayoutDetailsForm.tsx | Изменить реквизиты / Добавить реквизиты | открыть / переключить на экране | owner-logistics.spec.ts |
| компонент money/PayoutDetailsForm.tsx | Отмена | — | bather.spec.ts, buttons.spec.ts, money.spec.ts, owner-brand.spec.ts |
| компонент money/PayoutDetailsForm.tsx | Сохранить реквизиты | отправка формы | owner-logistics.spec.ts |
| компонент money/PayoutsView.tsx | Показать | отправка формы | buttons.spec.ts, crm-tasks.spec.ts, money.spec.ts, owner.spec.ts |
| компонент orders/ActsPanel.tsx | Выехал к клиенту | — | driver.spec.ts, rental.spec.ts |
| компонент orders/ActsPanel.tsx | Не согласен | — | rental.spec.ts |
| компонент orders/ActsPanel.tsx | Оспорить акт | — | rental.spec.ts |
| компонент orders/ActsPanel.tsx | Отправить код ещё раз | — | buttons.spec.ts |
| компонент orders/ActsPanel.tsx | Подписать акт | — | rental.spec.ts |
| компонент orders/ActsPanel.tsx | Сдать баню / Отправить клиенту на подпись | отправка формы | driver.spec.ts, rental.spec.ts |
| компонент orders/BreachActions.tsx | Баню не привезли | — | breach.spec.ts |
| компонент orders/BreachActions.tsx | Забронировать замену | — | breach.spec.ts |
| компонент orders/BreachActions.tsx | Не отказываться | — | buttons.spec.ts |
| компонент orders/BreachActions.tsx | Отказаться | — | breach.spec.ts, buttons.spec.ts, payments.spec.ts |
| компонент orders/BreachActions.tsx | Отказаться и принять штраф | — | breach.spec.ts |
| компонент orders/BreachActions.tsx | Отказаться от заказа | — | breach.spec.ts, buttons.spec.ts |
| компонент orders/BreachActions.tsx | Отказаться от рейса | — | breach.spec.ts |
| компонент orders/Chat.tsx | Отправить | отправка формы | bather.spec.ts, booking.spec.ts, buttons.spec.ts, driver.spec.ts, owner.spec.ts, rental.spec.ts, requests.spec.ts |
| компонент orders/ReviewForm.tsx | … из 5 | открыть / переключить на экране | rental.spec.ts |
| компонент orders/ReviewForm.tsx | Оставить отзыв | отправка формы | bather.spec.ts, rental.spec.ts |
| компонент owner/IcalPanel.tsx | Подключить / Сохранить | отправка формы | bather.spec.ts, certificates.spec.ts, course.spec.ts, crm-calls.spec.ts, demand.spec.ts, ical.spec.ts, marketing.spec.ts, money.spec.ts, notify.spec.ts, owner-brand.spec.ts, owner-logistics.spec.ts, owner.spec.ts, staff-telegram.spec.ts, telegram.spec.ts |
| компонент owner/IcalPanel.tsx | Скопировано / Копировать | — | Буфер обмена; ссылка проверяется по тексту |
| компонент owner/SummaryClient.tsx | Отклонить | открыть / переключить на экране | bather.spec.ts, buttons.spec.ts, owner-brand.spec.ts, owner.spec.ts |
| компонент owner/SummaryClient.tsx | Отклонить заявку | — | buttons.spec.ts, owner-brand.spec.ts |
| компонент owner/SummaryClient.tsx | Подтвердить | обработчик act | admin.spec.ts, certificates.spec.ts, money.spec.ts, owner-home.spec.ts |
| компонент owner/SummaryClient.tsx | Скрыть от клиентов / Показывать клиентам …: … | PATCH /api/owner/brand | owner-brand.spec.ts |
| компонент owner/TelegramCard.tsx | Отключить | — | demand.spec.ts, money.spec.ts |
| компонент owner/TelegramCard.tsx | Подключить Telegram | — | staff-telegram.spec.ts, telegram.spec.ts |
| компонент referral/CopyButton.tsx | Скопировано / Копировать | — | Буфер обмена; ссылка проверяется по тексту |
| компонент referral/CourseClient.tsx | Урок пройден: | — | course.spec.ts |
| компонент referral/QrMaterials.tsx | {k.title} | открыть / переключить на экране | qr.spec.ts |
| компонент referral/QrMaterials.tsx | Распечатать | печать | Печать системным диалогом; макеты проверяются в qr.spec |
| компонент referral/QrMaterials.tsx | Скачать PNG | обработчик downloadStory | qr.spec.ts |
| компонент RequestForm.tsx | Отправить заявку | отправка формы | requests.spec.ts |
| компонент search/HeroSearch.tsx | {c.name} | обработчик pick | booking.spec.ts, cart.spec.ts, driver.spec.ts, owner-brand.spec.ts |
| компонент search/HeroSearch.tsx | Определить моё местоположение | — | Геолокация браузера — в безголовом браузере недоступна; адрес вводится вручную в тестах |
| компонент search/HeroSearch.tsx | Подобрать бани и чаны / Найти баню | отправка формы | booking.spec.ts, content.spec.ts, hydration.spec.ts, requests.spec.ts, site-header.spec.ts |
| компонент search/HeroSearch.tsx | С доставкой | открыть / переключить на экране | content.spec.ts |
| компонент search/HeroSearch.tsx | Самовывоз | открыть / переключить на экране | content.spec.ts |
| компонент search/SearchForm.tsx | {c.name} | обработчик pick | booking.spec.ts, cart.spec.ts, driver.spec.ts, owner-brand.spec.ts |
| компонент search/SearchForm.tsx | Найти баню | отправка формы | booking.spec.ts, content.spec.ts, hydration.spec.ts, requests.spec.ts, site-header.spec.ts |
| компонент search/SearchForm.tsx | Определить моё местоположение | — | Геолокация браузера — в безголовом браузере недоступна; адрес вводится вручную в тестах |
| компонент search/SearchTopBar.tsx | {c.name} | открыть / переключить на экране | booking.spec.ts, cart.spec.ts, driver.spec.ts, owner-brand.spec.ts |
| компонент search/SearchTopBar.tsx | Найти | отправка формы | booking.spec.ts, buttons.spec.ts, content.spec.ts, driver.spec.ts, hydration.spec.ts, requests.spec.ts, site-header.spec.ts |

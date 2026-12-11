import { expect, test, type Browser, type Page } from "@playwright/test";
import { call, completeOrder, iso, login, mskLocal, publishedBath, randomPhone, sql, sqlValue } from "./helpers";

const ORIGIN = "http://localhost:3100";

async function becomeBather(browser: Browser, name: string, ip: string): Promise<{ page: Page; close: () => Promise<void> }> {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip } });
  const page = await ctx.newPage();
  await login(page, randomPhone());
  await expect(page).toHaveURL(/\/account$/);
  await page.getByRole("link", { name: "Стать банщиком" }).click();
  await page.getByLabel("Имя и фамилия").fill(name);
  await page.getByLabel("Город").fill("Истра");
  await page.getByLabel("Радиус выезда, км").fill("40");
  await page.getByLabel("Опыт, лет").fill("7");
  await page.getByLabel("Рассказ для клиентов").fill("Парю 7 лет, классика с дубом и берёзой.");
  await page.getByRole("button", { name: "Стать банщиком" }).click();
  await expect(page.getByText("Нужно принять правила для банщиков.")).toBeVisible();
  await page.getByRole("checkbox", { name: /Принимаю правила/ }).check();
  await page.getByRole("button", { name: "Стать банщиком" }).click();
  await expect(page).toHaveURL(/\/master$/);
  return { page, close: () => ctx.close() };
}

test.describe("Банщик к заказу (прототипы 7.2 и 10.x)", () => {
  test("заявка из корзины → предложения мастеров → анкета здоровья → выбор и оплата → парение → отзыв и начисление", async ({ browser }) => {
    test.setTimeout(300_000);
    const title = `Баня-банщик ${Date.now()}`;
    const { id: bathId, owner, ctx: ownerCtx } = await publishedBath(browser, title, "198.51.100.240");
    // Видеоинструкция к бане — клиент увидит её в заказе
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(64)]);
    expect((await owner.request.post("/api/media/video", { headers: { origin: ORIGIN }, multipart: { bathId, file: { name: "v.mp4", mimeType: "video/mp4", buffer: mp4 } } })).status()).toBe(201);

    const andrey = await becomeBather(browser, "Андрей Соколов", "198.51.100.241");
    const irina = await becomeBather(browser, "Ирина Волкова", "198.51.100.242");

    // Анкета мастера: услуги, дни, на линии
    await andrey.page.getByLabel("Рассказ для клиентов").fill("Парю 7 лет, учился в школе парения. Мягкое парение для новичков.");
    await andrey.page.getByRole("button", { name: "+ Добавить услугу" }).click();
    await andrey.page.getByLabel("Услуга 7", { exact: true }).fill("Парение с вениками из можжевельника");
    await andrey.page.getByLabel("Услуга 7: цена от").fill("4000");
    await andrey.page.getByRole("button", { name: "День Вс" }).click();
    await andrey.page.getByRole("button", { name: "День Вс" }).click();
    await andrey.page.getByRole("button", { name: "Сохранить анкету" }).click();
    await expect(andrey.page.getByTestId("master-message")).toHaveText("Анкета сохранена");
    await andrey.page.getByRole("switch", { name: "На линии · принимаю заявки" }).click();
    await expect(andrey.page.getByRole("switch", { name: "На линии · принимаю заявки" })).toHaveAttribute("aria-checked", "false");
    await andrey.page.getByRole("switch", { name: "На линии · принимаю заявки" }).click();
    await expect(andrey.page.getByRole("switch", { name: "На линии · принимаю заявки" })).toHaveAttribute("aria-checked", "true");

    // Клиент оплатил баню с заявкой на банщика, владелец подтвердил — заявка открылась
    const clientPhone = randomPhone();
    const cctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.243" } });
    const client = await cctx.newPage();
    await login(client, clientPhone);
    await expect(client).toHaveURL(/\/account$/);
    // Профиль клиента (прототип 7.4): имя, почта, адрес по умолчанию, согласия
    await client.getByLabel("Имя", { exact: true }).fill("Мария Клиентова");
    await client.getByLabel("Почта для чеков").fill("maria@example.com");
    await client.getByLabel("Адрес по умолчанию").fill("Истра, ул. Советская, 1");
    await client.getByRole("checkbox", { name: /Присылать акции и напоминания/ }).uncheck();
    await client.getByRole("button", { name: "Сохранить профиль" }).click();
    await expect(client.getByTestId("profile-message")).toHaveText("Профиль сохранён");
    await client.reload();
    await expect(client.getByLabel("Адрес по умолчанию")).toHaveValue("Истра, ул. Советская, 1");
    const paid = await call(client, "POST", "/api/checkout", { bathId, deliveryAt: iso(mskLocal(6, 12)), pickupAt: iso(mskLocal(7, 12)), selfPickup: false, address: { text: "Истра", lat: 55.9196, lng: 36.8642 }, extras: [], bather: { hours: 3, adults: 2, kids: 0 }, method: "card", consent: true });
    expect(paid.status).toBe(201);
    const orderId = (paid.data.ids as string[])[0] as string;
    expect((await call(owner, "POST", `/api/orders/${orderId}/confirm`)).status).toBe(200);
    expect(sqlValue(`SELECT status FROM bather_requests WHERE order_id = '${orderId}'`)).toBe("open");
    const number = sqlValue(`SELECT number FROM orders WHERE id = '${orderId}'`);

    // Андрей присылает цену, задаёт вопрос в чате
    await andrey.page.goto("/master/requests");
    await expect(andrey.page.getByTestId("master-requests")).toContainText("3 ч · 2 взрослых");
    await andrey.page.getByTestId("master-requests").getByRole("link").first().click();
    await expect(andrey.page.getByTestId("master-request")).toContainText(`заказ ${number}`);
    await andrey.page.getByRole("button", { name: "Цена: больше" }).click();
    await andrey.page.getByRole("button", { name: "Цена: меньше" }).click();
    await andrey.page.getByLabel("Что входит").fill("3 часа, вся компания. Классическое парение каждому. Свои веники дуб + берёза");
    await andrey.page.getByLabel("Сообщение клиенту").fill("Приеду к 13:00, когда баня прогреется.");
    await andrey.page.getByRole("button", { name: /^Отправить предложение/ }).click();
    await expect(andrey.page.getByTestId("offer-message")).toHaveText("Предложение отправлено клиенту");
    await andrey.page.getByRole("button", { name: "Задать вопрос клиенту" }).click();
    await expect(andrey.page).toHaveURL(/\/master\/chats\?t=/);
    await andrey.page.getByLabel("Сообщение").fill("Здравствуйте! Есть ли у гостей аллергия на мёд? Мой номер 89161234567");
    await andrey.page.getByRole("button", { name: "Отправить" }).click();
    await expect(andrey.page.getByTestId("chat-messages")).toContainText("[контакт скрыт]");

    // Ирина: сначала «Не интересно», потом передумала — предложение и отзыв предложения, снова предложение
    await irina.page.goto("/master/requests");
    await irina.page.getByTestId("master-requests").getByRole("link").first().click();
    await irina.page.getByRole("button", { name: "Не интересно" }).click();
    await irina.page.reload();
    await irina.page.getByRole("button", { name: /^Отправить предложение/ }).click();
    await irina.page.getByRole("button", { name: "Отозвать предложение" }).click();
    await expect(irina.page.getByRole("button", { name: /^Обновить предложение/ })).toBeVisible();
    await irina.page.getByRole("button", { name: /^Обновить предложение/ }).click();
    await expect(irina.page.getByTestId("offer-message")).toHaveText("Предложение отправлено клиенту");

    // Клиент: анкета здоровья с отдельным согласием, два предложения
    await client.goto("/account/bather");
    const health = client.getByTestId("health");
    await health.getByLabel("Возраст: гость 1").fill("42");
    await health.getByLabel("Аллергия: гость 2").fill("мёд");
    await health.getByRole("button", { name: "Сохранить анкету" }).click();
    await expect(health.getByRole("alert")).toContainText("согласие");
    await health.getByRole("checkbox", { name: /Согласен на обработку данных о здоровье/ }).check();
    await health.getByRole("button", { name: "Сохранить анкету" }).click();
    await expect(health).toContainText("мёд");
    await health.getByRole("button", { name: "Изменить анкету" }).click();
    await health.getByLabel("Опыт: гость 1").fill("часто");
    await health.getByRole("checkbox", { name: /Согласен на обработку данных о здоровье/ }).check();
    await health.getByRole("button", { name: "Сохранить анкету" }).click();
    await expect(health).toContainText("часто");
    expect(sqlValue(`SELECT count(*) FROM consents c JOIN bather_requests r ON r.client_id = c.user_id WHERE r.order_id = '${orderId}' AND c.kind = 'health_data'`)).toBe("2");
    // Анкета хранится зашифрованной, в отдельной таблице
    const requestId = sqlValue(`SELECT id FROM bather_requests WHERE order_id = '${orderId}'`);
    expect(sqlValue(`SELECT position(convert_to('мёд', 'UTF8') in data_enc) FROM bather_health_forms WHERE request_id = '${requestId}'`)).toBe("0");
    // Пока мастер не выбран, анкету никто не открывал
    expect(sqlValue(`SELECT count(*) FROM health_access_log WHERE request_id = '${requestId}'`)).toBe("0");

    await expect(client.getByTestId("bather-offer")).toHaveCount(2);
    await client.getByRole("button", { name: "Отклонить: Ирина Волкова" }).click();
    await expect(client.getByTestId("bather-offer").filter({ hasText: "Ирина Волкова" })).toContainText("Предложение отклонено");
    await client.getByRole("button", { name: "Написать мастеру: Андрей Соколов" }).click();
    await expect(client).toHaveURL(/\/account\/chats\?t=/);
    await expect(client.getByTestId("chat-messages")).toContainText("аллергия на мёд");
    await client.goto("/account/bather");
    await client.getByRole("button", { name: "Выбрать и оплатить: Андрей Соколов" }).click();
    await client.getByTestId("bather-confirm").getByRole("button", { name: "Отмена" }).click();
    await client.getByRole("button", { name: "Выбрать и оплатить: Андрей Соколов" }).click();
    await expect(client.getByTestId("bather-confirm")).toContainText("тестовый режим");
    await client.getByTestId("bather-confirm").getByRole("button", { name: /^Оплатить/ }).click();
    await expect(client.getByTestId("bather-offer").filter({ hasText: "Андрей Соколов" })).toContainText("✓ Выбран и оплачен");
    // Передумал (до визита больше суток) — деньги назад, заявка снова открыта; Андрей обновляет цену, клиент выбирает снова
    await client.getByRole("button", { name: "Отменить выбор" }).click();
    await expect(client.getByTestId("bather-offer")).toHaveCount(2);
    expect(sqlValue(`SELECT status FROM payments WHERE client_id = (SELECT client_id FROM orders WHERE id = '${orderId}') AND purpose = 'bather' ORDER BY created_at DESC LIMIT 1`)).toBe("refunded");
    await andrey.page.goto(`/master/requests?r=${requestId}`);
    await andrey.page.getByRole("button", { name: /^Обновить предложение/ }).click();
    await expect(andrey.page.getByTestId("offer-message")).toHaveText("Предложение отправлено клиенту");
    await client.reload();
    await client.getByRole("button", { name: "Выбрать и оплатить: Андрей Соколов" }).click();
    await client.getByTestId("bather-confirm").getByRole("button", { name: /^Оплатить/ }).click();
    await expect(client.getByTestId("bather-offer").filter({ hasText: "Андрей Соколов" })).toContainText("✓ Выбран и оплачен");

    // Мастер видит выезд и анкету (только после выбора)
    await andrey.page.goto("/master/jobs");
    await expect(andrey.page.getByTestId("master-jobs")).toContainText(`заказ ${number}`);
    // В списке выездов анкета не раскрывается — только ссылка на заявку
    await expect(andrey.page.getByTestId("master-jobs")).not.toContainText("мёд");
    await andrey.page.getByTestId("job-health").click();
    await expect(andrey.page.getByTestId("master-health")).toContainText("мёд");
    // Просмотр записан в журнал от имени выбранного мастера, и журнал нельзя исправить
    expect(Number(sqlValue(`SELECT count(*) FROM health_access_log WHERE request_id = '${requestId}' AND viewer_role = 'bather'`))).toBeGreaterThanOrEqual(1);
    expect(sqlValue(`SELECT count(DISTINCT viewer_id) FROM health_access_log WHERE request_id = '${requestId}'`)).toBe("1");
    expect(() => sql(`DELETE FROM health_access_log WHERE request_id = '${requestId}'`)).toThrow();
    expect(() => sql(`UPDATE health_access_log SET viewer_id = gen_random_uuid() WHERE request_id = '${requestId}'`)).toThrow();

    // Заказ клиента: видео, «Продлить», «Добавить допы»
    await client.goto(`/account/orders/${orderId}`);
    await client.getByRole("button", { name: "Смотреть" }).click();
    await expect(client.getByTestId("order-video")).toBeVisible();
    await client.getByTestId("ask-extend").click();
    await expect(client.getByTestId("ask-extend")).toHaveText("✓ Попросили владельца в чате");
    await client.getByTestId("ask-extras").click();
    await expect(client.getByTestId("chat-messages")).toContainText("Хочу добавить допы к заказу");

    // Баню сдали — парение состоялось: начисление мастеру за вычетом 10 %, анкета удалена
    await completeOrder(client, owner, clientPhone, orderId);
    expect(sqlValue(`SELECT status FROM bather_requests WHERE order_id = '${orderId}'`)).toBe("done");
    expect(sqlValue(`SELECT count(*) FROM bather_health_forms WHERE request_id = '${requestId}'`)).toBe("0");
    // Журнал просмотров после удаления анкеты остаётся
    expect(Number(sqlValue(`SELECT count(*) FROM health_access_log WHERE request_id = '${requestId}'`))).toBeGreaterThanOrEqual(1);
    const price = Number(sqlValue(`SELECT price FROM bather_offers WHERE status = 'accepted' AND request_id = (SELECT id FROM bather_requests WHERE order_id = '${orderId}')`));
    expect(sqlValue(`SELECT amount FROM ledger_entries WHERE idempotency_key LIKE 'bather:%:steam' AND order_id = '${orderId}'`)).toBe(String(price));
    expect(Number(sqlValue(`SELECT coalesce(sum(amount), 0) FROM ledger_entries WHERE idempotency_key LIKE 'bather:%:commission' AND order_id = '${orderId}'`))).toBeGreaterThan(0);

    // Отзыв о мастере и ответ
    await client.goto("/account/bather");
    await client.getByRole("radio", { name: "Мастеру 4 из 5" }).click();
    await client.getByLabel("Отзыв о мастере").fill("Отличный пар, всё объяснил.");
    await client.getByRole("button", { name: "Оставить отзыв мастеру" }).click();
    await expect(client.getByTestId("bather-my-review")).toContainText("Отличный пар");
    await andrey.page.goto("/master/jobs");
    await expect(andrey.page.getByTestId("master-review")).toContainText("Отличный пар");
    await andrey.page.getByTestId("master-review").getByRole("button", { name: "Ответить" }).click();
    await andrey.page.getByLabel("Ответ на отзыв").fill("Спасибо! Ждём снова.");
    await andrey.page.getByRole("button", { name: "Отправить ответ" }).click();
    await expect(andrey.page.getByTestId("master-review")).toContainText("Ваш ответ: Спасибо!");
    await andrey.page.goto("/master/referral");
    await expect(andrey.page.getByTestId("referral-link")).toBeVisible();

    await andrey.close();
    await irina.close();
    await cctx.close();
    await ownerCtx.close();
  });
});

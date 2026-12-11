import { expect, test } from "@playwright/test";
import { call, login, loginHere, mskLocal, publishedBath, randomPhone, sql, sqlValue } from "./helpers";

test.describe("Этап 3: клиент находит и бронирует баню, владелец подтверждает", () => {
  test("поиск → карточка с допом → вход внутри брони → заявка → подтверждение владельцем → чат", async ({ browser }) => {
    test.setTimeout(180_000);
    const title = `Баня для приёмки ${Date.now()}`;
    const { id, owner, ctx } = await publishedBath(browser, title);

    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.41" } });
    const client = await clientCtx.newPage();
    await client.goto("/");
    await client.getByLabel("Куда привезти").fill("Звени");
    await client.getByRole("option").getByRole("button", { name: /Звенигород/ }).click();
    await client.getByLabel("Привезти", { exact: true }).fill(mskLocal(5, 12));
    await client.getByLabel("Забрать", { exact: true }).fill(mskLocal(6, 12));
    await client.getByRole("button", { name: "Найти баню" }).click();

    await expect(client).toHaveURL(/\/search\?/);
    const card = client.getByTestId("results").locator("li", { hasText: title });
    await expect(card).toBeVisible();
    // 1 сутки 10 000 ₽ + доставка и забор по тарифу
    await expect(card).toContainText(/1 сут\. — 10\s000\s₽/);
    await card.getByRole("link", { name: "Подробнее" }).click();

    await expect(client.getByRole("heading", { name: title })).toBeVisible();
    await expect(client.getByTestId("bath-photos").locator("img")).toHaveCount(3);
    const before = await client.getByTestId("offer-total").textContent();
    await client.getByRole("button", { name: "Добавить Берёзовый веник" }).click();
    await client.getByRole("button", { name: "Добавить Берёзовый веник" }).click();
    await expect(client.getByTestId("qty-Берёзовый веник")).toHaveText("2");
    await expect(client.getByTestId("offer-total")).not.toHaveText(before ?? "");
    await client.getByRole("link", { name: "Заказать" }).click();

    // Шаг 1 «Заказ» → шаг 2 «Вход по SMS» внутри брони → шаг 3 «Оплата» → «Бронь отправлена»
    await expect(client).toHaveURL(/\/checkout\?/);
    await expect(client.getByTestId("checkout-lines")).toContainText("Берёзовый веник × 2");
    await expect(client.getByTestId("test-mode")).toBeVisible();
    await client.getByLabel("Пожелания владельцу").fill("Позвоните у ворот");
    await client.getByRole("button", { name: "Дальше — вход по SMS" }).click();
    const clientPhone = randomPhone();
    await loginHere(client, clientPhone);
    await expect(client).toHaveURL(/step=3/);
    // Бонусы на балансе: 300 ₽ — списываем переключателем
    // Рекламный бонус база начислит только пришедшему по активной рекламной ссылке
    const campaign = sqlValue(`SELECT gen_random_uuid()`);
    sql(`INSERT INTO ad_campaigns (id, code, title) VALUES ('${campaign}', substr(md5(random()::text), 1, 8), 'e2e booking')`);
    sql(`UPDATE users SET ad_campaign_id = '${campaign}' WHERE phone = '+7${clientPhone}'`);
    sql(`INSERT INTO bonus_txs (id, user_id, amount, kind, idempotency_key) SELECT gen_random_uuid(), id, 30000, 'ad_welcome', 'ad_welcome:' || id FROM users WHERE phone = '+7${clientPhone}'`);
    await client.reload();
    await client.getByRole("switch", { name: /🎁 Списать бонусы/ }).click();
    await expect(client.getByRole("switch", { name: /🎁 Списать бонусы/ })).toHaveAttribute("aria-checked", "true");
    await expect(client.getByTestId("cancellation-scale")).toContainText("отмена бесплатно");
    await client.getByRole("radio", { name: /СБП/ }).click();
    const pay = client.getByRole("button", { name: /^Оплатить/ });
    await expect(pay).toBeDisabled();
    await client.getByRole("checkbox", { name: /Согласен с офертой/ }).check();
    // Согласие на рекламу — отдельная пустая галочка, оплату не блокирует; за первое согласие — 300 ₽ на следующий заказ
    const ads = client.getByRole("checkbox", { name: /Присылать акции и напоминания/ });
    await expect(ads).not.toBeChecked();
    await expect(client.getByTestId("marketing-consent")).toContainText(/\+300\s₽ бонусами на следующий заказ/);
    await ads.check();
    await pay.click();
    await expect(client).toHaveURL(/\/checkout\/done\?g=/);
    expect(sqlValue(`SELECT count(*) FROM consents c JOIN users u ON u.id = c.user_id WHERE u.phone = '+7${clientPhone}' AND c.kind = 'marketing' AND c.revoked_at IS NULL`)).toBe("1");
    expect(sqlValue(`SELECT amount FROM bonus_txs b JOIN users u ON u.id = b.user_id WHERE u.phone = '+7${clientPhone}' AND b.kind = 'consent_bonus'`)).toBe("30000");
    await expect(client.getByTestId("booking-sent")).toContainText("Бронь отправлена владельцу");
    await client.getByRole("link", { name: "Открыть личный кабинет" }).click();

    await expect(client).toHaveURL(/\/account\/orders\/[0-9a-f-]{36}$/);
    await expect(client.getByTestId("order-status")).toHaveText("Ждёт подтверждения");
    await expect(client.getByTestId("countdown")).toContainText(/осталось 0?\d:\d\d/);
    const orderUrl = client.url();

    // Контакты в чате до открытия телефонов скрываются
    await client.getByLabel("Сообщение").fill("Мой номер 8 912 345 67 14, звоните");
    await client.getByRole("button", { name: "Отправить" }).click();
    await expect(client.getByTestId("chat-note")).toContainText("Контакты скрыты");
    await expect(client.getByTestId("chat-messages")).toContainText("[контакт скрыт]");
    await expect(client.getByTestId("chat-messages")).not.toContainText("912 345");

    // Владелец видит заявку с таймером и подтверждает
    await owner.goto("/owner/orders");
    const fresh = owner.getByTestId("new-orders").locator("li", { hasText: title });
    await expect(fresh).toBeVisible();
    await expect(fresh.getByTestId("countdown")).toBeVisible();
    await fresh.getByRole("link").click();
    await expect(owner.getByTestId("order-lines")).toContainText("Берёзовый веник × 2");
    await expect(owner.getByTestId("chat-messages")).toContainText("[контакт скрыт]");
    await expect(owner.getByTestId("counterpart")).toContainText("•");
    await owner.getByRole("button", { name: "Принять" }).click();
    await expect(owner.getByTestId("order-status")).toHaveText("Подтверждён");

    await client.goto(orderUrl);
    await expect(client.getByTestId("order-status")).toHaveText("Подтверждён");
    await expect(client.getByTestId("chat-messages")).toContainText("Владелец подтвердил заявку");
    await expect(client.getByTestId("counterpart")).toContainText("телефон откроется за 3 ч");

    // Даты заняты: баня пропала из выдачи на эти даты, повторная бронь — 409
    await client.goto(`/search?addr=x&lat=55.7299&lng=36.8553&from=${mskLocal(5, 12)}&to=${mskLocal(6, 12)}`);
    await expect(client.getByText(title)).toHaveCount(0);
    const otherCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.42" } });
    const other = await otherCtx.newPage();
    await login(other, randomPhone());
    await expect(other).toHaveURL(/\/account$/);
    const dt = (local: string) => new Date(`${local}:00+03:00`).toISOString();
    const dup = await call(other, "POST", "/api/orders", {
      bathId: id,
      deliveryAt: dt(mskLocal(5, 15)),
      pickupAt: dt(mskLocal(6, 15)),
      selfPickup: false,
      address: { text: "Звенигород", lat: 55.7299, lng: 36.8553 },
      extras: [],
    });
    expect(dup.status).toBe(409);
    expect(dup.data.error).toBe("dates_taken");

    // Чужой заказ недоступен
    const orderId = orderUrl.split("/").pop() as string;
    expect((await call(other, "GET", `/api/orders/${orderId}`)).status).toBe(404);
    expect((await call(other, "POST", `/api/orders/${orderId}/messages`, { text: "привет" })).status).toBe(404);
    expect((await call(other, "POST", `/api/orders/${orderId}/cancel`, {})).status).toBe(404);
    expect((await call(other, "POST", `/api/orders/${orderId}/confirm`)).status).toBe(403);

    // Сумму считает сервер: подмена цены в запросе невозможна (лишнее поле отвергается)
    const forged = await call(other, "POST", "/api/orders", {
      bathId: id,
      deliveryAt: dt(mskLocal(9, 12)),
      pickupAt: dt(mskLocal(10, 12)),
      selfPickup: false,
      address: { text: "Звенигород", lat: 55.7299, lng: 36.8553 },
      extras: [],
      orderTotal: 1,
    });
    expect(forged.status).toBe(422);

    // Свою баню забронировать нельзя
    const own = await call(owner, "POST", "/api/orders", {
      bathId: id,
      deliveryAt: dt(mskLocal(12, 12)),
      pickupAt: dt(mskLocal(13, 12)),
      selfPickup: false,
      address: { text: "Звенигород", lat: 55.7299, lng: 36.8553 },
      extras: [],
    });
    expect(own.status).toBe(403);

    await otherCtx.close();
    await clientCtx.close();
    await ctx.close();
  });

  test("10 минут без ответа: заявка сорвана, даты освобождены; отмена клиентом", async ({ browser }) => {
    test.setTimeout(120_000);
    const title = `Баня для таймера ${Date.now()}`;
    const { id, ctx } = await publishedBath(browser, title);

    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.43" } });
    const client = await clientCtx.newPage();
    await login(client, randomPhone());
    await expect(client).toHaveURL(/\/account$/);
    const dt = (local: string) => new Date(`${local}:00+03:00`).toISOString();
    const body = (d: number) => ({
      bathId: id,
      deliveryAt: dt(mskLocal(d, 12)),
      pickupAt: dt(mskLocal(d + 1, 12)),
      selfPickup: false,
      address: { text: "Истра", lat: 55.9196, lng: 36.8642 },
      extras: [],
    });

    const first = await call(client, "POST", "/api/orders", body(7));
    expect(first.status).toBe(201);
    // Имитируем, что 10 минут прошли
    sql(`UPDATE orders SET confirm_by = now() - interval '1 minute' WHERE id = '${first.data.id as string}'`);
    await client.goto(`/account/orders/${first.data.id as string}`);
    await expect(client.getByTestId("order-status")).toHaveText("Владелец не ответил");
    // Даты свободны — можно забронировать снова
    const again = await call(client, "POST", "/api/orders", body(7));
    expect(again.status).toBe(201);

    // Отмена до подтверждения — бесплатно
    await client.goto(`/account/orders/${again.data.id as string}`);
    await client.getByRole("button", { name: "Отменить заказ" }).click();
    await client.getByRole("button", { name: "Да, отменить" }).click();
    await expect(client.getByTestId("order-status")).toHaveText("Отменён");

    // Поиск: время меньше чем через 3 часа — понятная ошибка
    await client.goto(`/search?addr=x&lat=55.9196&lng=36.8642&from=${mskLocal(0, 0)}&to=${mskLocal(1, 0)}`);
    await expect(client.getByText("не раньше чем через 3 часа")).toBeVisible();

    await clientCtx.close();
    await ctx.close();
  });
});

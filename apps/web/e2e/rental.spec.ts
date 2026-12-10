import { expect, test } from "@playwright/test";
import { call, lastCode, login, mskLocal, newConfirmedOrder, photoFiles, publishedBath, randomPhone, sql, sqlValue, staffIp, staffWith2FA, toPickupSent } from "./helpers";

test.describe("Этап 4: аренда с фото-актами и отзыв", () => {
  test("выезд → акт выдачи с подписью кодом → сдача → акт забора → завершение → отзыв и ответ → модерация отзыва", async ({ browser }) => {
    test.setTimeout(240_000);
    const title = `Баня для аренды ${Date.now()}`;
    const { id: bathId, owner, ctx } = await publishedBath(browser, title, "198.51.100.50");
    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.51" } });
    const client = await clientCtx.newPage();
    const clientPhone = randomPhone();
    await login(client, clientPhone);
    await expect(client).toHaveURL(/\/account$/);
    const orderId = await newConfirmedOrder(client, owner, bathId, 5);

    // Владелец: выезд и акт выдачи
    await owner.goto(`/owner/orders/${orderId}`);
    await owner.getByRole("button", { name: "Выехал к клиенту" }).click();
    await expect(owner.getByTestId("order-status")).toHaveText("В пути");
    const handover = owner.getByTestId("act-form-handover");
    await expect(handover.getByLabel("Веник", { exact: true })).toBeChecked();
    await handover.getByLabel("Замечания").fill("Царапина на правой стенке");
    // Без фото на подпись не отправить
    await handover.getByRole("button", { name: "Отправить клиенту на подпись" }).click();
    await expect(owner.getByTestId("acts")).toContainText("минимум 2 фото");
    await handover.locator('input[type="file"]').setInputFiles(await photoFiles());
    await expect(owner.getByTestId("act-photos-handover").locator("img")).toHaveCount(2, { timeout: 20_000 });
    await handover.getByRole("button", { name: "Отправить клиенту на подпись" }).click();
    await expect(owner.getByTestId("act-handover").getByTestId("act-status")).toHaveText("ждёт подписи клиента");

    // Клиент: проверяет фото и подписывает кодом
    await client.goto(`/account/orders/${orderId}`);
    const card = client.getByTestId("act-handover");
    await expect(card.locator("img")).toHaveCount(2);
    await expect(card).toContainText("Царапина на правой стенке");
    await card.getByLabel("Код подписи").fill("000000");
    await card.getByRole("button", { name: "Подписать акт" }).click();
    await expect(client.getByTestId("act-error")).toContainText("Неверный код");
    await card.getByLabel("Код подписи").fill(await lastCode(clientPhone));
    await card.getByRole("button", { name: "Подписать акт" }).click();
    await expect(client.getByTestId("order-status")).toHaveText("У клиента");
    await expect(client.getByTestId("act-handover").getByTestId("act-status")).toHaveText("подписан");

    // Клиент сдаёт баню
    const ret = client.getByTestId("act-form-return");
    await ret.getByLabel("Нужна уборка").check();
    await ret.locator('input[type="file"]').setInputFiles(await photoFiles());
    await expect(client.getByTestId("act-photos-return").locator("img")).toHaveCount(2, { timeout: 20_000 });
    await ret.getByRole("button", { name: "Сдать баню" }).click();
    await expect(client.getByTestId("order-status")).toHaveText("На заборе");

    // Владелец: акт забора с решением
    await owner.reload();
    await expect(owner.getByTestId("act-return")).toContainText("Нужна уборка");
    const pickup = owner.getByTestId("act-form-pickup");
    await pickup.getByLabel("Решение по залогу").selectOption("cleaning");
    await pickup.locator('input[type="file"]').setInputFiles(await photoFiles());
    await expect(owner.getByTestId("act-photos-pickup").locator("img")).toHaveCount(2, { timeout: 20_000 });
    await pickup.getByRole("button", { name: "Отправить клиенту на подпись" }).click();
    await expect(owner.getByTestId("act-pickup").getByTestId("act-status")).toHaveText("ждёт подписи клиента");

    // Клиент подписывает забор → заказ завершён
    await client.reload();
    await expect(client.getByTestId("act-pickup")).toContainText("Удержать за уборку");
    await client.getByTestId("act-pickup").getByLabel("Код подписи").fill(await lastCode(clientPhone));
    await client.getByTestId("act-pickup").getByRole("button", { name: "Подписать акт" }).click();
    await expect(client.getByTestId("order-status")).toHaveText("Завершён");

    // Подписанный акт изменить нельзя
    const relock = await call(owner, "POST", `/api/orders/${orderId}/acts`, { stage: "pickup", checks: {}, notes: "подмена", decision: "agree" });
    expect(relock.status).toBe(403);

    // Подарок за отзыв: владелец включает (по умолчанию скидка 10 %), меняет на веники и обратно
    await owner.goto(`/owner/reviews?bath=${bathId}`);
    await owner.getByRole("switch", { name: "Подарок за отзыв" }).click();
    await expect(owner.getByTestId("gift-kind")).toContainText("Скидка 10 %");
    await owner.getByRole("button", { name: "изменить" }).click();
    await owner.getByRole("radio", { name: "Веники в подарок к следующему заказу" }).click();
    await expect(owner.getByTestId("gift-kind")).toContainText("Веники в подарок");
    await owner.getByRole("button", { name: "изменить" }).click();
    await owner.getByRole("radio", { name: "Скидка 10 % на следующий заказ" }).click();
    await expect(owner.getByTestId("gift-kind")).toContainText("Скидка 10 %");

    // Отзыв: контакты скрываются
    const form = client.getByTestId("review-form");
    await form.getByRole("radio", { name: "4 из 5" }).click();
    await form.getByLabel("Отзыв").fill("Отличная баня! Пишите мне 89123456714");
    await form.getByRole("button", { name: "Оставить отзыв" }).click();
    await expect(client.getByTestId("my-review")).toContainText("★★★★");
    await expect(client.getByTestId("my-review")).toContainText("[контакт скрыт]");
    expect((await call(client, "POST", `/api/orders/${orderId}/review`, { rating: 5, text: "ещё раз" })).status).toBe(409);

    // Рейтинг и отзыв в карточке бани
    await client.goto(`/baths/${bathId}`);
    await expect(client.getByTestId("bath-rating")).toContainText("★ 4,0");
    await expect(client.getByTestId("bath-rating")).toContainText(/1\s*отзыв после заказов/);
    await expect(client.getByTestId("reviews")).toContainText("Отличная баня!");

    // Ответ владельца
    await owner.goto("/owner/reviews");
    await owner.getByRole("button", { name: "Ответить" }).click();
    await owner.getByLabel("Ответ на отзыв").fill("Спасибо, ждём снова!");
    await owner.getByRole("button", { name: "Отправить ответ" }).click();
    await expect(owner.getByTestId("owner-reviews")).toContainText("ВАШ ОТВЕТСпасибо, ждём снова!");
    await client.reload();
    await expect(client.getByTestId("reviews")).toContainText("Владелец: Спасибо, ждём снова!");

    // Подарок за отзыв — в следующем заказе у этого владельца: −10 % аренды
    expect(sqlValue(`SELECT kind FROM review_gifts WHERE review_id = (SELECT id FROM reviews WHERE order_id = '${orderId}')`)).toBe("discount10");
    await client.goto(`/checkout?bath=${bathId}&addr=Истра&lat=55.9196&lng=36.8642&from=${mskLocal(20, 12)}&to=${mskLocal(21, 12)}`);
    await expect(client.getByTestId("checkout-gift")).toContainText("Подарок за отзыв: −10 % аренды");

    // Модератор скрывает отзыв
    const modCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const mod = await modCtx.newPage();
    await staffWith2FA(mod, "moderator");
    await mod.getByRole("link", { name: "Отзывы" }).click();
    await mod.getByTestId("admin-reviews").locator("li", { hasText: "Отличная баня!" }).getByRole("button", { name: "Скрыть" }).click();
    await expect(mod.getByTestId("admin-reviews").locator("li", { hasText: "Отличная баня!" }).getByRole("button", { name: "Вернуть" })).toBeVisible();
    await client.reload();
    await expect(client.getByTestId("reviews")).toHaveCount(0);

    // Заказы модератору не положены (матрица прав); поддержка видит завершённый заказ
    await expect(mod.getByRole("link", { name: "Заказы" })).toHaveCount(0);
    const supCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const sup = await supCtx.newPage();
    await staffWith2FA(sup, "support");
    await sup.getByRole("link", { name: "Заказы" }).click();
    await expect(sup.getByTestId("admin-orders")).toContainText(title);
    await supCtx.close();

    await modCtx.close();
    await clientCtx.close();
    await ctx.close();
  });

  test("спор по акту забора и автоприём через 24 часа", async ({ browser }) => {
    test.setTimeout(180_000);
    const title = `Баня для спора ${Date.now()}`;
    const { id: bathId, owner, ctx } = await publishedBath(browser, title, "198.51.100.52");
    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.53" } });
    const client = await clientCtx.newPage();
    const clientPhone = randomPhone();
    await login(client, clientPhone);
    await expect(client).toHaveURL(/\/account$/);

    // Спор
    const o1 = await newConfirmedOrder(client, owner, bathId, 5);
    await toPickupSent(client, owner, clientPhone, o1);
    await client.goto(`/account/orders/${o1}`);
    const card = client.getByTestId("act-pickup");
    await card.getByRole("button", { name: "Не согласен" }).click();
    await card.getByLabel("Что не так").fill("Сколы были до аренды, есть на фото выдачи");
    await card.getByRole("button", { name: "Оспорить акт" }).click();
    await expect(client.getByTestId("act-pickup").getByTestId("act-status")).toHaveText("оспорен");
    await expect(client.getByTestId("order-status")).toHaveText("На заборе");

    const modCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const mod = await modCtx.newPage();
    await staffWith2FA(mod, "support");
    await mod.getByRole("link", { name: "Споры" }).click();
    const dispute = mod.getByTestId("disputes").locator("li", { hasText: title });
    await expect(dispute).toContainText("Сколы были до аренды");
    await expect(dispute.locator("img")).toHaveCount(6);
    await modCtx.close();

    // Автоприём: клиент молчит 24 часа
    const o2 = await newConfirmedOrder(client, owner, bathId, 8);
    const actId = await toPickupSent(client, owner, clientPhone, o2);
    sql(`UPDATE acts SET code_sent_at = now() - interval '25 hours' WHERE id = '${actId}'`);
    await client.goto(`/account/orders/${o2}`);
    await expect(client.getByTestId("order-status")).toHaveText("Завершён");
    await expect(client.getByTestId("act-pickup").getByTestId("act-status")).toHaveText("принят автоматически");

    await clientCtx.close();
    await ctx.close();
  });
});

test.describe("Этап 4: юридические страницы, SEO, cookies", () => {
  test("юр. документы, страница города, robots и sitemap, баннер cookies", async ({ page, request }) => {
    await page.goto("/");
    await expect(page.getByTestId("cookie-banner")).toBeVisible();
    await page.getByRole("button", { name: "Только необходимые" }).click();
    await expect(page.getByTestId("cookie-banner")).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("cookie-banner")).toHaveCount(0);
    // Без номера счётчика и без согласия Метрика не загружается
    expect(await page.locator('script[src*="mc.yandex"]').count()).toBe(0);

    await page.getByRole("link", { name: "Политика персональных данных" }).click();
    await expect(page.getByRole("heading", { name: "Политика обработки персональных данных" })).toBeVisible();
    await expect(page.getByTestId("legal-draft")).toBeVisible();
    // Отдельное согласие на обработку ПДн (156-ФЗ) доступно из подвала, не только при входе
    await page.getByRole("link", { name: "Согласие на обработку данных", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Согласие на обработку персональных данных" })).toBeVisible();
    for (const slug of ["terms", "offer-client", "offer-owner", "cookies"]) {
      expect((await request.get(`/legal/${slug}`)).status(), slug).toBe(200);
    }
    expect((await request.get("/legal/unknown")).status()).toBe(404);

    await page.goto("/arenda-bani");
    await page.getByRole("link", { name: "Истра" }).click();
    await expect(page).toHaveURL(/\/arenda-bani\/istra$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Аренда мобильной бани в Истре");
    await expect(page).toHaveTitle(/Аренда мобильной бани в Истре с доставкой/);
    expect((await request.get("/arenda-bani/atlantida")).status()).toBe(404);

    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Disallow: /"); // до запуска сайт закрыт для поисковиков
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain("/arenda-bani/istra");
    expect(sitemap).toContain("/legal/privacy");
  });
});

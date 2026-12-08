import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { call, iso, lastCode, login, mskLocal, newConfirmedOrder, publishedBath, randomPhone, sql, sqlValue, staffIp, staffWith2FA, uploadActPhotos } from "./helpers";

/**
 * Кнопки, которых не касались сценарные тесты (карта: docs/qa/button-map.md). Каждая нажимается, проверяется результат.
 */
const ORIGIN = "http://localhost:3100";

test.describe("Каждая кнопка работает", () => {
  test("вход: «Изменить номер»; cookies: «Разрешить аналитику»; поиск: сортировка и фильтры", async ({ browser }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.210" } });
    const page = await ctx.newPage();

    await page.goto("/");
    const banner = page.getByTestId("cookie-banner");
    await expect(banner).toBeVisible();
    await banner.getByRole("button", { name: "Разрешить аналитику" }).click();
    await expect(banner).toHaveCount(0);
    expect((await ctx.cookies()).find((c) => c.name === "gv_consent")?.value).toBe("analytics");
    await page.reload();
    await expect(page.getByTestId("cookie-banner")).toHaveCount(0);

    await page.goto("/login");
    const phone = randomPhone();
    await page.getByLabel("Телефон").fill(phone);
    await page.getByRole("button", { name: "Получить код" }).click();
    await expect(page.getByLabel("Код из SMS")).toBeVisible();
    await page.getByRole("button", { name: "Изменить номер" }).click();
    await expect(page.getByLabel("Телефон")).toBeVisible();
    await expect(page.getByLabel("Код из SMS")).toHaveCount(0);

    await page.goto(`/search?addr=Истра&lat=55.9196&lng=36.8642&from=${mskLocal(23, 12)}&to=${mskLocal(24, 12)}`);
    await page.locator('select[name="sort"]').selectOption("distance");
    await expect(page).toHaveURL(/sort=distance/);
    await page.getByTestId("filter-cap").locator("summary").click();
    await page.getByLabel("Гостей от").fill("4");
    await page.getByTestId("filter-cap").getByRole("button", { name: "Показать" }).click();
    await expect(page).toHaveURL(/cap=4/);
    await expect(page).toHaveURL(/sort=distance/);
    await expect(page.locator('select[name="sort"]')).toHaveValue("distance");
    await expect(page.getByText("от 4 человек")).toBeVisible();
    await page.getByRole("link", { name: "Сбросить" }).first().click();
    await expect(page).not.toHaveURL(/cap=4/);
  });

  test("владелец: календарь по месяцам, удаление фото, шаги мастера, «Убрать» доп, отклонение заявки", async ({ browser }) => {
    test.setTimeout(180_000);
    const title = `Баня-кнопки ${Date.now()}`;
    const { id: bathId, owner } = await publishedBath(browser, title, "198.51.100.211");

    // Календарь: вперёд и назад по месяцам
    await owner.goto("/owner/calendar");
    const month = owner.getByTestId("calendar-month");
    const now = (await month.textContent())!;
    await owner.getByRole("button", { name: "Следующий месяц" }).click();
    await expect(month).not.toHaveText(now);
    await owner.getByRole("button", { name: "Предыдущий месяц" }).click();
    await expect(month).toHaveText(now);

    // Режим кабинета: переключение роли в профиле
    await owner.goto("/account");
    await owner.getByRole("radio", { name: "Клиент" }).click();
    await expect(owner.getByTestId("active-role")).toContainText("Клиент");
    await owner.getByRole("radio", { name: "Владелец бани" }).click();
    await expect(owner.getByTestId("active-role")).toContainText("Владелец бани");

    // «+ Добавить баню» → «Отмена» закрывает форму без создания
    await owner.goto("/owner/baths");
    const drafts = sqlValue(`SELECT count(*) FROM baths WHERE owner_id = (SELECT owner_id FROM baths WHERE id = '${bathId}')`);
    await owner.getByRole("button", { name: "+ Добавить баню" }).click();
    await expect(owner.getByRole("button", { name: "Создать черновик" })).toBeVisible();
    await owner.getByRole("button", { name: "Отмена" }).click();
    await expect(owner.getByRole("button", { name: "Создать черновик" })).toHaveCount(0);
    expect(sqlValue(`SELECT count(*) FROM baths WHERE owner_id = (SELECT owner_id FROM baths WHERE id = '${bathId}')`)).toBe(drafts);

    // Черновик: удаление фото и переход по шагам мастера
    const draft = await call(owner, "POST", "/api/owner/baths", { title: "Черновик для кнопок", type: "barrel" });
    const buffer = await sharp({ create: { width: 900, height: 600, channels: 3, background: "#445566" } }).jpeg().toBuffer();
    const up = await owner.request.post("/api/media", { headers: { origin: ORIGIN }, multipart: { kind: "bath_photo", bathId: draft.data.id as string, file: { name: "p.jpg", mimeType: "image/jpeg", buffer } } });
    expect(up.status()).toBe(201);
    await owner.goto(`/owner/baths/${draft.data.id as string}`);
    await expect(owner.getByTestId("photos").locator("img")).toHaveCount(1);
    await owner.getByRole("button", { name: "Удалить фото" }).click();
    await expect(owner.getByTestId("photos").locator("img")).toHaveCount(0);
    await owner.getByRole("button", { name: /Шаг 4: Правила и видео/ }).click();
    await expect(owner.getByRole("textbox", { name: "Правила бани" })).toBeVisible();

    // Карточка: «Добавить» и «Убрать» доп
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.212" } });
    const client = await ctx.newPage();
    await client.goto(`/baths/${bathId}?addr=Истра&lat=55.9196&lng=36.8642&from=${mskLocal(25, 12)}&to=${mskLocal(26, 12)}`);
    await client.getByRole("button", { name: "Добавить Берёзовый веник" }).click();
    await client.getByRole("button", { name: "Добавить Берёзовый веник" }).click();
    await client.getByRole("button", { name: "Убрать Берёзовый веник" }).click();
    await expect(client.getByTestId("qty-Берёзовый веник")).toHaveText("1");
    await client.getByRole("button", { name: "Убрать Берёзовый веник" }).click();
    await expect(client.getByTestId("qty-Берёзовый веник")).toHaveText("0");
    // Галочка добавляет одну штуку, повторная — убирает
    await client.getByRole("checkbox", { name: /Берёзовый веник/ }).check();
    await expect(client.getByTestId("qty-Берёзовый веник")).toHaveText("1");
    await client.getByRole("checkbox", { name: /Берёзовый веник/ }).uncheck();
    await expect(client.getByTestId("qty-Берёзовый веник")).toHaveText("0");

    // Отклонение заявки с причиной
    await login(client, randomPhone());
    await expect(client).toHaveURL(/\/account$/);
    const o = await call(client, "POST", "/api/orders", { bathId, deliveryAt: iso(mskLocal(27, 12)), pickupAt: iso(mskLocal(28, 12)), selfPickup: false, address: { text: "Истра", lat: 55.9196, lng: 36.8642 }, extras: [] });
    expect(o.status).toBe(201);
    await owner.goto(`/owner/orders/${o.data.id as string}`);
    await owner.getByRole("button", { name: "Отклонить", exact: true }).click();
    await owner.getByLabel("Причина отказа").fill("Баня на ремонте");
    await owner.getByRole("button", { name: "Отклонить заявку" }).click();
    await expect.poll(() => sqlValue(`SELECT concat_ws('|', status, cancel_reason) FROM orders WHERE id = '${o.data.id as string}'`)).toBe("cancelled|Баня на ремонте");
  });

  test("заказ: «Повезу сам», «Не отказываться», «Отправить код ещё раз»", async ({ browser }) => {
    test.setTimeout(180_000);
    const { id: bathId, owner } = await publishedBath(browser, `Баня-заказ-кнопки ${Date.now()}`, "198.51.100.213");
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.214" } });
    const client = await ctx.newPage();
    const phone = randomPhone();
    await login(client, phone);
    await expect(client).toHaveURL(/\/account$/);
    const orderId = await newConfirmedOrder(client, owner, bathId, 29);

    await owner.goto(`/owner/orders/${orderId}`);
    const leg = owner.getByTestId("logistics").getByTestId("leg-delivery");
    await leg.getByRole("button", { name: "Найти водителя портала" }).click();
    await expect(leg.getByTestId("leg-status")).toHaveText("ищем водителя");
    await leg.getByRole("button", { name: "Повезу сам" }).click();
    await expect(leg.getByTestId("leg-status")).toHaveText("везу сам");

    await owner.getByRole("button", { name: "Отказаться от заказа" }).click();
    await expect(owner.getByTestId("owner-withdraw")).toBeVisible();
    await owner.getByRole("button", { name: "Не отказываться" }).click();
    await expect(owner.getByTestId("owner-withdraw")).toHaveCount(0);
    expect(sqlValue(`SELECT status FROM orders WHERE id = '${orderId}'`)).toBe("confirmed");

    // Акт выдачи отправлен; повтор кода — сначала пауза, потом проходит
    const act = await call(owner, "POST", `/api/orders/${orderId}/acts`, { stage: "handover", checks: { kit: { brooms: true } }, notes: "", decision: null });
    await uploadActPhotos(owner, act.data.id as string);
    expect((await call(owner, "POST", `/api/acts/${act.data.id as string}/request-signature`)).status).toBe(200);
    const first = await lastCode(phone);
    await owner.reload();
    await owner.getByRole("button", { name: "Отправить код ещё раз" }).click();
    await expect(owner.getByTestId("act-error")).toContainText("повторно через минуту");
    sql(`UPDATE acts SET code_sent_at = now() - interval '2 minutes' WHERE id = '${act.data.id as string}'`);
    await owner.getByRole("button", { name: "Отправить код ещё раз" }).click();
    await expect.poll(async () => (await lastCode(phone)) !== first).toBe(true);
  });

  test("водитель: «Обновить» срок ОСАГО; модератор: «Заблокировать» водителя", async ({ browser }) => {
    test.setTimeout(150_000);
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.215" } });
    const driver = await ctx.newPage();
    await login(driver, randomPhone());
    await expect(driver).toHaveURL(/\/account$/);
    expect((await call(driver, "POST", "/api/driver/onboard", { name: "Кнопочный Водитель", legalForm: "self_employed", inn: "500100732259", city: "Истра", radiusKm: 50, hasBE: false, experienceYears: 3, rules: true })).status).toBe(201);
    const v = await call(driver, "POST", "/api/driver/vehicles", { kind: "car", brand: "Лада", model: "Веста", year: 2022, plate: "Е123КХ77", towbar: true, maxTrailerKg: 1000, osagoUntil: "2027-01-15" });
    expect(v.status).toBe(201);

    await driver.goto("/driver/vehicles");
    await driver.getByLabel("Новый срок ОСАГО").fill("2027-12-31");
    await driver.getByRole("button", { name: "Обновить" }).click();
    await expect.poll(() => sqlValue(`SELECT to_char(osago_until AT TIME ZONE 'Europe/Moscow', 'YYYY-MM-DD') FROM vehicles WHERE id = '${v.data.id as string}'`)).toBe("2027-12-31");
    await expect(driver.getByTestId("vehicle")).toContainText("31.12.2027");

    const adminCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const admin = await adminCtx.newPage();
    await staffWith2FA(admin, "moderator");
    await admin.goto("/admin/drivers");
    const card = admin.getByTestId("driver-card").filter({ hasText: "Кнопочный Водитель" });
    await card.getByTestId("driver-decision").getByLabel("Причина возврата").fill("Поддельные документы");
    await card.getByTestId("driver-decision").getByRole("button", { name: "Заблокировать" }).click();
    await expect.poll(() => sqlValue(`SELECT status FROM driver_profiles WHERE user_id = (SELECT driver_id FROM vehicles WHERE id = '${v.data.id as string}')`)).toBe("blocked");
    await driver.goto("/driver");
    await expect(driver.getByTestId("driver-blocked")).toContainText("Поддельные документы");
  });
});

import { expect, test, type Browser } from "@playwright/test";
import { call, login, newConfirmedOrder, publishedBath, randomPhone, sql } from "./helpers";

async function clientPage(browser: Browser, ip: string) {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip } });
  const page = await ctx.newPage();
  const phone = randomPhone();
  await login(page, phone);
  await expect(page).toHaveURL(/\/account$/);
  return { page, phone };
}

test.describe("Срывы: штрафы и автозамена", () => {
  test("владелец отказался от подтверждённого заказа → штраф 15 %, клиент бронирует замену в один клик", async ({ browser }) => {
    test.setTimeout(240_000);
    const stamp = Date.now();
    const { id: bathId, owner } = await publishedBath(browser, `Баня-срыв ${stamp}`, "198.51.100.90");
    await publishedBath(browser, `Баня-замена ${stamp}`, "198.51.100.91");
    const { page: client } = await clientPage(browser, "198.51.100.92");
    const orderId = await newConfirmedOrder(client, owner, bathId, 9);

    await owner.goto(`/owner/orders/${orderId}`);
    await owner.getByRole("button", { name: "Отказаться от заказа" }).click();
    const box = owner.getByTestId("owner-withdraw");
    await expect(box).toContainText("1 500 ₽");
    await box.getByLabel("Причина").fill("Сломался прицеп");
    await box.getByRole("button", { name: "Отказаться и принять штраф" }).click();
    await expect(owner.getByText("Заказ сорван: Сломался прицеп")).toBeVisible();

    await owner.goto("/owner/payouts");
    await expect(owner.getByTestId("sum-withheld")).toHaveText(/^1\s500\s₽$/);
    await expect(owner.getByTestId("ledger-rows")).toContainText("Штраф");

    // Повторный отказ невозможен
    expect((await call(owner, "POST", `/api/orders/${orderId}/withdraw`, { reason: "Ещё раз" })).status).toBe(409);

    await client.goto(`/account/orders/${orderId}`);
    await expect(client.getByTestId("breach-note")).toContainText("Сломался прицеп");
    const options = client.getByTestId("replacement");
    await expect(options.first()).toBeVisible();
    await expect(options.filter({ hasText: `Баня-срыв ${stamp}` })).toHaveCount(0);
    await options.first().getByRole("button", { name: "Забронировать замену" }).click();
    await expect(client).not.toHaveURL(new RegExp(orderId));
    await expect(client).toHaveURL(/\/account\/orders\/[0-9a-f-]{36}$/);
    await expect(client.getByText(/Владелец подтвердит заявку/)).toBeVisible();

    await client.goto(`/account/orders/${orderId}`);
    await expect(client.getByTestId("replacement-link")).toBeVisible();
    await expect(client.getByTestId("replacements")).toHaveCount(0);
  });

  test("водитель: отказ за сутки бесплатно, позже — штраф; «не привезли» → второй срыв и блокировка", async ({ browser }) => {
    test.setTimeout(240_000);
    const { id: bathId, owner } = await publishedBath(browser, `Баня-неявка ${Date.now()}`, "198.51.100.93");
    const { page: client } = await clientPage(browser, "198.51.100.94");
    const orderId = await newConfirmedOrder(client, owner, bathId, 10);

    // Проверенный водитель на линии
    const { page: driver } = await clientPage(browser, "198.51.100.95");
    const onboard = await call(driver, "POST", "/api/driver/onboard", { name: "Сергей Срывов", legalForm: "self_employed", inn: "500100732259", city: "Истра", radiusKm: 50, hasBE: true, experienceYears: 5, rules: true });
    expect(onboard.status).toBe(201);
    const v = await call(driver, "POST", "/api/driver/vehicles", { kind: "car", brand: "УАЗ", model: "Патриот", year: 2020, plate: "В777ОР50", towbar: true, maxTrailerKg: 2000, osagoUntil: "2027-12-01" });
    expect(v.status).toBe(201);
    sql(`UPDATE vehicles SET status = 'verified' WHERE id = '${v.data.id as string}'`);
    sql(`UPDATE driver_profiles SET status = 'verified', on_line = true WHERE user_id = (SELECT driver_id FROM vehicles WHERE id = '${v.data.id as string}')`);

    expect((await call(owner, "POST", `/api/orders/${orderId}/logistics`, { leg: "delivery", mode: "portal" })).status).toBe(200);
    // id рейса — из ленты водителя
    await driver.goto("/driver");
    const item = driver.getByTestId("feed-item").filter({ hasText: "Баня-неявка" }).first();
    await expect(item).toBeVisible();
    await item.getByRole("button", { name: "Взять" }).click();
    await expect(driver.getByTestId("feed-item").filter({ hasText: "Баня-неявка" })).toHaveCount(0);

    // За 10 дней — отказ без штрафа, рейс снова в ленте
    await driver.goto(`/driver/trips/${orderId}`);
    await driver.getByRole("button", { name: "Отказаться от рейса" }).click();
    await expect(driver.getByTestId("driver-withdraw")).toContainText("без штрафа");
    await driver.getByTestId("driver-withdraw").getByRole("button", { name: "Отказаться", exact: true }).click();
    await expect(driver).toHaveURL(/\/driver\/trips$/);
    await driver.goto("/driver");
    await driver.getByTestId("feed-item").filter({ hasText: "Баня-неявка" }).first().getByRole("button", { name: "Взять" }).click();
    await expect(driver.getByTestId("feed-item").filter({ hasText: "Баня-неявка" })).toHaveCount(0);

    // До доставки 2 часа — отказ со штрафом 5 000 ₽
    sql(`UPDATE orders SET delivery_at = now() + interval '2 hours' WHERE id = '${orderId}'`);
    await driver.goto(`/driver/trips/${orderId}`);
    await driver.getByRole("button", { name: "Отказаться от рейса" }).click();
    await expect(driver.getByTestId("driver-withdraw")).toContainText("штраф 5 000 ₽");
    await driver.getByTestId("driver-withdraw").getByRole("button", { name: "Отказаться", exact: true }).click();
    await expect(driver).toHaveURL(/\/driver\/trips$/);
    await driver.goto("/driver/payouts");
    await expect(driver.getByTestId("sum-withheld")).toHaveText(/^5\s000\s₽$/);

    // Берёт снова и не привозит: клиент сообщает через час после времени доставки
    await driver.goto("/driver");
    await driver.getByTestId("feed-item").filter({ hasText: "Баня-неявка" }).first().getByRole("button", { name: "Взять" }).click();
    await expect(driver.getByTestId("feed-item").filter({ hasText: "Баня-неявка" })).toHaveCount(0);
    expect((await call(client, "POST", `/api/orders/${orderId}/no-delivery`)).status).toBe(409); // ещё рано
    sql(`UPDATE orders SET delivery_at = now() - interval '2 hours' WHERE id = '${orderId}'`);
    await client.goto(`/account/orders/${orderId}`);
    await client.getByRole("button", { name: "Баню не привезли" }).click();
    await expect(client.getByTestId("breach-note")).toContainText("Баню не привезли");
    await expect(client.getByTestId("replacements")).toContainText("сдвинули");

    // Второй срыв — водитель заблокирован; владельцу штраф не начислен
    await driver.goto("/driver");
    await expect(driver.getByTestId("driver-blocked")).toContainText("повторные срывы");
    await owner.goto("/owner/payouts");
    await expect(owner.getByTestId("sum-withheld")).toHaveText(/^0\s₽$/);
  });
});

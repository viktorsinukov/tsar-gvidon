import { expect, test } from "@playwright/test";
import { call, iso, login, mskLocal, publishedBath, randomPhone } from "./helpers";

test.describe("Единая шапка, корзина и корпоративный заказ", () => {
  test("шапка одинаковая во всех разделах; после входа — корзина и кабинет справа вверху", async ({ page }) => {
    for (const path of ["/sertifikaty", "/korporativy", "/search", "/kontakty", "/legal/offer-client", "/login"]) {
      await page.goto(path);
      const header = page.getByTestId("site-header");
      await expect(header, path).toHaveCount(1);
      await expect(header.getByRole("navigation", { name: "Основное меню" }).getByRole("link")).toHaveText(["Найти баню", "Сертификаты", "Корпоративы", "Владельцам бань"]);
      await expect(header.getByRole("link", { name: "Войти" })).toBeVisible();
    }
    await page.goto("/");
    await expect(page.getByTestId("site-header")).toHaveCount(1);
    await login(page, randomPhone());
    await expect(page).toHaveURL(/\/account$/);
    await page.goto("/sertifikaty");
    const header = page.getByTestId("site-header");
    await expect(header.getByRole("link", { name: "Войти" })).toHaveCount(0);
    await expect(header.getByTestId("header-cart")).toHaveAttribute("href", "/search");
    await expect(header.getByRole("link", { name: "Личный кабинет" })).toHaveAttribute("href", "/account");
  });

  test("корпоратив: инструкция, поиск с галочками, несколько бань разных владельцев в одном заказе, корзина в шапке", async ({ browser }) => {
    test.setTimeout(180_000);
    const t1 = `Корп-бочка ${Date.now()}`;
    const t2 = `Корп-чан ${Date.now()}`;
    const b1 = await publishedBath(browser, t1, "198.51.100.250");
    const b2 = await publishedBath(browser, t2, "198.51.100.251");
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.252" } });
    const page = await ctx.newPage();
    await login(page, randomPhone());
    await expect(page).toHaveURL(/\/account$/);

    await page.goto("/korporativy");
    await expect(page.getByRole("button", { name: "Подобрать бани и чаны" })).toBeVisible();
    const from = mskLocal(12, 12);
    const to = mskLocal(13, 12);
    await page.goto(`/search?addr=Истра&lat=55.9196&lng=36.8642&from=${from}&to=${to}&corp=1`);
    await expect(page.getByTestId("corp-mode")).toContainText("Отметьте галочками");
    await expect(page.getByTestId("corp-count")).toHaveText("Отметьте галочками бани и чаны для вашего мероприятия");
    await page.getByRole("checkbox", { name: `Выбрать для корпоратива: ${t1}` }).check();
    await page.getByRole("checkbox", { name: `Выбрать для корпоратива: ${t2}` }).check();
    await expect(page.getByTestId("corp-count")).toContainText("Выбрано: 2 бани и чанов");
    await page.getByRole("checkbox", { name: `Выбрать для корпоратива: ${t2}` }).uncheck();
    await expect(page.getByTestId("corp-count")).toContainText("Выбрано: 1 баня");
    await page.getByRole("checkbox", { name: `Выбрать для корпоратива: ${t2}` }).check();
    await page.getByTestId("corp-checkout-link").click();
    await expect(page).toHaveURL(/\/checkout\?.*corp=1/);
    await expect(page.getByTestId("corp-checkout")).toContainText("Корпоративный заказ: 2 бани");
    await expect(page.getByText(t2).first()).toBeVisible();
    // Корзина в шапке запомнила оформление
    await expect(page.getByTestId("header-cart-count")).toHaveText("2");
    await page.goto("/sertifikaty");
    await expect(page.getByTestId("header-cart")).toHaveAttribute("href", /^\/checkout\?.*corp=1/);

    // Одна оплата — две заявки разным владельцам
    const r = await call(page, "POST", "/api/checkout", { bathId: b1.id, also: [b2.id], corp: true, deliveryAt: iso(from), pickupAt: iso(to), selfPickup: false, address: { text: "Истра", lat: 55.9196, lng: 36.8642 }, extras: [], method: "card", consent: true });
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    expect((r.data.ids as string[]).length).toBe(2);
    // Без признака корпоратива бани разных владельцев в один заказ не собираются
    const plain = await call(page, "POST", "/api/checkout", { bathId: b1.id, also: [b2.id], deliveryAt: iso(mskLocal(16, 12)), pickupAt: iso(mskLocal(17, 12)), selfPickup: false, address: { text: "Истра", lat: 55.9196, lng: 36.8642 }, extras: [], method: "card", consent: true });
    expect(plain.status).not.toBe(201);
    await ctx.close();
    await b1.ctx.close();
    await b2.ctx.close();
  });
});

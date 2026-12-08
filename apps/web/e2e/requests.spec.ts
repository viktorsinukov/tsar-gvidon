import { expect, test } from "@playwright/test";
import { call, randomPhone, sqlValue, staffIp, staffWith2FA } from "./helpers";

test.describe("Меню главной, сертификаты и корпоративы", () => {
  test("пункты меню и кнопки главной ведут на свои страницы и блоки", async ({ page }) => {
    await page.goto("/");
    const menu = () => page.getByRole("navigation", { name: "Основное меню" });
    // Пункты шапки ведут на свои внутренние страницы, а не прокручивают главную
    await menu().getByRole("link", { name: "Корпоративы" }).click();
    await expect(page).toHaveURL(/\/korporativy$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Несколько бань и чанов — одним заказом");
    await expect(page.getByTestId("corp-steps")).toContainText("Отметьте галочками несколько");
    await menu().getByRole("link", { name: "Владельцам бань" }).click();
    await expect(page).toHaveURL(/\/become-owner|\/login/);
    await page.goto("/");
    await page.getByRole("link", { name: "Подобрать для компании" }).click();
    await expect(page).toHaveURL(/\/korporativy$/);
    await page.goto("/");
    await page.getByRole("link", { name: "Разместить баню" }).click();
    await expect(page).toHaveURL(/\/become-owner|\/login/);
    await page.goto("/");
    await menu().getByRole("link", { name: "Сертификаты" }).click();
    await expect(page).toHaveURL(/\/sertifikaty$/);
    await page.goto("/");
    await menu().getByRole("link", { name: "Найти баню" }).click();
    await expect(page).toHaveURL(/\/search$/);
    await page.goto("/");
    await page.getByRole("link", { name: "Контакты" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Контакты");
  });

  test("заявка на корпоратив: телефон шифруется, поддержка видит, открывает номер и меняет статус", async ({ browser }) => {
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.170" } });
    const page = await ctx.newPage();
    const phone = randomPhone();
    const name = `Корпоратив ${Date.now()}`;
    await page.goto("/korporativy");
    const form = page.getByTestId("request-form");
    await form.getByLabel("Как к вам обращаться").fill(name);
    await form.getByLabel("Телефон").fill(`8${phone}`);
    await form.getByLabel("Город").fill("Истра");
    await form.getByLabel("Дата мероприятия").fill("27 декабря");
    await form.getByLabel("Сколько гостей").fill("14");
    await form.getByLabel("Пожелания").fill("Две бочки и чан");
    await expect(form.getByRole("button", { name: "Отправить заявку" })).toBeDisabled();
    await form.getByRole("checkbox").check();
    await form.getByRole("button", { name: "Отправить заявку" }).click();
    await expect(page.getByTestId("request-sent")).toBeVisible();

    expect(sqlValue(`SELECT concat_ws('|', kind, city, event_date, guests, phone_last4) FROM service_requests WHERE name = '${name}'`)).toBe(`corporate|Истра|27 декабря|14|${phone.slice(-4)}`);
    expect(sqlValue(`SELECT count(*) FROM service_requests WHERE name = '${name}' AND encode(phone_enc, 'escape') LIKE '%${phone}%'`)).toBe("0");

    const admin = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } })).newPage();
    await staffWith2FA(admin, "support");
    await admin.goto("/admin/requests");
    const row = admin.getByTestId("request-row").filter({ hasText: name });
    await expect(row).toContainText("Корпоратив");
    await expect(row).toContainText("14 гостей");
    await row.getByRole("button", { name: /показать/ }).click();
    await expect(row.getByTestId("request-phone")).toHaveText(`+7${phone}`);
    expect(Number(sqlValue(`SELECT count(*) FROM audit_log WHERE action = 'admin.requests.reveal_phone'`))).toBeGreaterThan(0);
    await row.getByLabel("Статус заявки").selectOption("in_work");
    await expect.poll(() => sqlValue(`SELECT status FROM service_requests WHERE name = '${name}'`)).toBe("in_work");

    // Без входа сотрудника — админские адреса не отвечают
    const id = sqlValue(`SELECT id FROM service_requests WHERE name = '${name}'`);
    expect((await call(page, "POST", `/api/admin/requests/${id}/reveal`)).status).toBe(404);
  });

  test("без согласия заявка не принимается, с одного IP — не больше 5 в час", async ({ browser }) => {
    const page = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.171" } })).newPage();
    await page.goto("/sertifikaty");
    const body = { kind: "certificate", name: "Спам", phone: `8${randomPhone()}` };
    expect((await call(page, "POST", "/api/requests", body)).status).toBe(422);
    expect((await call(page, "POST", "/api/requests", { ...body, phone: "123", consent: true })).status).toBe(422);
    for (let i = 0; i < 5; i++) expect((await call(page, "POST", "/api/requests", { ...body, consent: true })).status).toBe(201);
    expect((await call(page, "POST", "/api/requests", { ...body, consent: true })).status).toBe(429);
  });
});

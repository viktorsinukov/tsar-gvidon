import { expect, test } from "@playwright/test";
import { call, login, randomPhone, sqlValue, staffIp, staffWith2FA } from "./helpers";

test.describe("Приглашения владельцев в админке", () => {
  test("загрузка CSV, шифрованный телефон, статусы, «не беспокоить», автоотметка регистрации", async ({ browser }) => {
    test.setTimeout(150_000);
    // Уже зарегистрированный пользователь из базы
    const existingCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.160" } });
    const existing = await existingCtx.newPage();
    const existingPhone = randomPhone();
    await login(existing, existingPhone);
    await expect(existing).toHaveURL(/\/account$/);

    const fresh = randomPhone();
    const quiet = randomPhone();
    const city = `Тестоград${Date.now()}`;
    const csv = `телефон;имя;город;источник;ссылка\r\n+7${existingPhone};Уже с нами;${city};avito;https://avito.ru/1\r\n8${fresh};"Иван ""Бочка""";${city};avito;https://avito.ru/2\r\n8${quiet};Молчун;${city};база;\r\n12345;Битый;${city};;\r\n`;

    const adminCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const admin = await adminCtx.newPage();
    await staffWith2FA(admin, "support");
    await admin.goto("/admin/leads");
    await admin.getByLabel("Файл базы владельцев").setInputFiles({ name: "base.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await expect(admin.getByTestId("lead-import-message")).toContainText("Добавлено: 3, уже были: 0, неверных номеров: 1");
    // Повторная загрузка — без дублей
    await admin.getByLabel("Файл базы владельцев").setInputFiles({ name: "base.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await expect(admin.getByTestId("lead-import-message")).toContainText("Добавлено: 0, уже были: 3");

    // Телефон в базе не хранится открытым текстом
    expect(sqlValue(`SELECT count(*) FROM owner_leads WHERE city = '${city}' AND (encode(phone_enc, 'escape') LIKE '%${fresh}%' OR phone_hash LIKE '%${fresh}%')`)).toBe("0");

    await admin.goto(`/admin/leads?city=${encodeURIComponent(city)}`);
    const rows = admin.getByTestId("lead-row");
    await expect(rows).toHaveCount(3);
    await expect(rows.filter({ hasText: "Уже с нами" }).getByLabel("Статус")).toHaveValue("registered");
    const ivan = rows.filter({ hasText: 'Иван "Бочка"' });
    await expect(ivan.getByLabel("Статус")).toHaveValue("new");
    await ivan.getByRole("button", { name: /показать/ }).click();
    await expect(ivan.getByTestId("lead-phone")).toHaveText(`+7${fresh}`);
    expect(Number(sqlValue(`SELECT count(*) FROM audit_logs WHERE action = 'admin.leads.reveal_phone'`))).toBeGreaterThan(0);
    await ivan.getByLabel("Статус").selectOption("invited");
    await ivan.getByLabel("Заметка").fill("Перезвонить в среду");
    await ivan.getByLabel("Заметка").blur();
    await expect.poll(() => sqlValue(`SELECT concat_ws('|', status, note) FROM owner_leads WHERE city = '${city}' AND name LIKE 'Иван%'`)).toBe("invited|Перезвонить в среду");

    // «Не беспокоить» — номер больше не выдаётся
    const silent = rows.filter({ hasText: "Молчун" });
    await silent.getByLabel("Статус").selectOption("do_not_contact");
    await expect(silent.getByRole("button", { name: /показать/ })).toBeDisabled();
    const silentId = sqlValue(`SELECT id FROM owner_leads WHERE city = '${city}' AND name = 'Молчун'`);
    expect((await call(admin, "POST", `/api/admin/leads/${silentId}/reveal`)).status).toBe(409);

    // Иван регистрируется сам — статус меняется автоматически
    const ivanCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.161" } });
    const ivanPage = await ivanCtx.newPage();
    await login(ivanPage, fresh);
    await expect(ivanPage).toHaveURL(/\/account$/);
    expect(sqlValue(`SELECT status FROM owner_leads WHERE city = '${city}' AND name LIKE 'Иван%'`)).toBe("registered");

    // Другие роли сотрудников базу не видят
    const modCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const mod = await modCtx.newPage();
    await staffWith2FA(mod, "moderator");
    expect((await mod.goto("/admin/leads"))?.status()).toBe(404);
    expect((await call(mod, "POST", `/api/admin/leads/${silentId}/reveal`)).status).toBe(404);
  });
});

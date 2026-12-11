import { expect, test } from "@playwright/test";
import { CRON_SECRET } from "../playwright.config";
import { completeOrder, lastSms, login, newConfirmedOrder, publishedBath, randomPhone, sql, sqlValue, staffIp, staffWith2FA } from "./helpers";

/** Повторные заказы и согласие на рекламу (решение Виктора 11.12.2026). */
test.describe("Повторные заказы", () => {
  test("согласие в профиле даёт 300 ₽ один раз; через 11 месяцев — напоминание по SMS; «Заказать снова»; отчёт в админке", async ({ browser }) => {
    test.setTimeout(240_000);
    const title = `Баня для повторов ${Date.now()}`;
    const { id: bathId, owner } = await publishedBath(browser, title, "198.51.100.170");
    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.171" } });
    const client = await clientCtx.newPage();
    const phone = randomPhone();
    await login(client, phone);
    await expect(client).toHaveURL(/\/account$/);
    const userId = sqlValue(`SELECT id FROM users WHERE phone = '+7${phone}'`);
    expect(userId).toMatch(/^[0-9a-f-]{36}$/);

    const orderId = await newConfirmedOrder(client, owner, bathId, 5);
    await completeOrder(client, owner, phone, orderId);
    // Заказ закончился 340 дней назад
    sql(`UPDATE orders SET delivery_at = now() - interval '341 days', pickup_at = now() - interval '340 days', created_at = now() - interval '345 days' WHERE id = '${orderId}'`);
    const sweep = () => client.request.get("/api/cron/sweep?repeat=1", { headers: { authorization: `Bearer ${CRON_SECRET}` } });

    // Без согласия на рекламу напоминания нет
    expect((await sweep()).status()).toBe(200);
    expect(sqlValue(`SELECT count(*) FROM orders WHERE id = '${orderId}' AND repeat_reminded_at IS NOT NULL`)).toBe("0");

    // Клиент сам отмечает согласие в профиле — 300 ₽ на следующий заказ
    await client.goto("/account");
    await client.getByLabel("Имя").fill("Мария");
    const consent = client.getByRole("checkbox", { name: /Присылать акции и напоминания/ });
    await expect(consent).not.toBeChecked();
    await expect(client.getByRole("form", { name: "Профиль" })).toContainText(/\+300\s₽ бонусами на следующий заказ/);
    await consent.check();
    await client.getByRole("button", { name: "Сохранить профиль" }).click();
    await expect(client.getByTestId("profile-message")).toContainText(/Начислено 300\s₽ бонусами/);
    // Отписался и подписался снова — второго бонуса нет
    await consent.uncheck();
    await client.getByRole("button", { name: "Сохранить профиль" }).click();
    await expect(client.getByTestId("profile-message")).toHaveText("Профиль сохранён");
    await consent.check();
    await client.getByRole("button", { name: "Сохранить профиль" }).click();
    await expect(client.getByTestId("profile-message")).toHaveText("Профиль сохранён");
    expect(sqlValue(`SELECT sum(amount) FROM bonus_txs WHERE user_id = '${userId}' AND kind = 'consent_bonus'`)).toBe("30000");

    // Напоминание — одно, с названием бани, ссылкой и отпиской
    expect((await sweep()).status()).toBe(200);
    const text = await lastSms(phone, /год назад вы парились/);
    expect(text).toContain(title.slice(0, 27));
    expect(text).toMatch(/\/account\/orders Отписаться — в профиле$/);
    expect(sqlValue(`SELECT count(*) FROM orders WHERE id = '${orderId}' AND repeat_reminded_at IS NOT NULL`)).toBe("1");
    const remindedAt = sqlValue(`SELECT repeat_reminded_at FROM orders WHERE id = '${orderId}'`);
    expect((await sweep()).status()).toBe(200);
    expect(sqlValue(`SELECT repeat_reminded_at FROM orders WHERE id = '${orderId}'`)).toBe(remindedAt);

    // «Заказать снова» — та же баня и тот же адрес
    await client.goto("/account/orders?f=done");
    await client.getByTestId("repeat-order").first().click();
    await expect(client).toHaveURL(new RegExp(`/baths/${bathId}\\?addr=`));
    await expect(client.getByRole("heading", { name: title })).toBeVisible();

    // Отчёт для админки
    const adminCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const admin = await adminCtx.newPage();
    await staffWith2FA(admin, "admin");
    await admin.goto("/admin/funnel");
    await expect(admin.getByTestId("returning")).toContainText("Клиентов с завершённым заказом");
    await expect(admin.getByTestId("returning")).toContainText("Отправлено напоминаний");
    await expect(admin.getByTestId("returning-share")).toHaveText(/\d+ · \d+ %/);
  });
});

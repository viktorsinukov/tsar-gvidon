import { expect, test } from "@playwright/test";
import { CRON_SECRET } from "../playwright.config";
import { call, login, mskLocal, publishedBath, randomPhone, sql, sqlValue } from "./helpers";

/**
 * Путь денег как с ЮKassa (песочница): заморозка → заявка владельцу → списание после подтверждения;
 * отказ от оплаты — бронь снимается, деньги не списаны.
 */
test.describe("Оплата через платёжный сервис (песочница ЮKassa)", () => {
  test("заморозка, подтверждение владельцем и списание; отказ от оплаты снимает бронь", async ({ browser }) => {
    test.setTimeout(180_000);
    const title = `Бочка-оплата ${Date.now()}`;
    const bath = await publishedBath(browser, title, "198.51.100.210");

    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.211" } });
    await ctx.addCookies([{ name: "gv-e2e-pay", value: "sandbox", url: "http://localhost:3100" }]);
    const client = await ctx.newPage();
    await login(client, randomPhone());
    await expect(client).toHaveURL(/\/account$/);

    // 1. Оформление → страница оплаты; владелец заявку ещё не видит
    await client.goto(`/checkout?bath=${bath.id}&addr=Истра&lat=55.9196&lng=36.8642&from=${mskLocal(14, 12)}&to=${mskLocal(15, 12)}&step=3`);
    await client.getByRole("checkbox", { name: /Согласен с офертой/ }).check();
    await client.getByRole("button", { name: /^Оплатить/ }).click();
    await expect(client).toHaveURL(/\/pay\/sandbox\/sbx-/);
    await expect(client.getByTestId("sandbox-banner")).toBeVisible();
    const orderId = sqlValue(`SELECT id FROM orders WHERE bath_id = '${bath.id}' ORDER BY created_at DESC LIMIT 1`);
    expect(sqlValue(`SELECT status FROM orders WHERE id = '${orderId}'`)).toBe("awaiting_payment");
    expect(sqlValue(`SELECT p.status || '|' || p.provider FROM payments p JOIN orders o ON o.payment_id = p.id WHERE o.id = '${orderId}'`)).toBe("pending|sandbox");
    await bath.owner.goto("/owner/orders");
    await expect(bath.owner.getByTestId("order-row").filter({ hasText: title })).toHaveCount(0);

    // 2. Оплата прошла — деньги заморожены, заявка ушла владельцу
    await client.getByRole("button", { name: "Оплатить (тестовая карта)" }).click();
    await expect(client.getByTestId("booking-sent")).toContainText(title);
    expect(sqlValue(`SELECT status FROM orders WHERE id = '${orderId}'`)).toBe("awaiting_confirmation");
    expect(sqlValue(`SELECT p.status || '|' || p.captured FROM payments p JOIN orders o ON o.payment_id = p.id WHERE o.id = '${orderId}'`)).toBe("authorized|0");

    // 3. Владелец подтвердил — списание замороженной суммы (аренда + залог)
    expect((await call(bath.owner, "POST", `/api/orders/${orderId}/confirm`)).status).toBe(200);
    expect(sqlValue(`SELECT p.status || '|' || (p.captured = p.amount + p.deposit) FROM payments p JOIN orders o ON o.payment_id = p.id WHERE o.id = '${orderId}'`)).toBe("paid|true");

    // 3а. Клиент отменил за 14 дней — бесплатно: аренда и залог возвращаются на карту полностью
    expect((await call(client, "POST", `/api/orders/${orderId}/cancel`, { reason: "" })).status).toBe(200);
    expect(sqlValue(`SELECT p.status || '|' || (p.refunded = p.captured) FROM payments p JOIN orders o ON o.payment_id = p.id WHERE o.id = '${orderId}'`)).toBe("refunded|true");
    expect(sqlValue(`SELECT count(*) FROM order_events WHERE order_id = '${orderId}' AND type = 'refunded'`)).toBe("1");

    // 4. Вторая бронь: отказ от оплаты — заказ отменён, даты свободны
    await client.goto(`/checkout?bath=${bath.id}&addr=Истра&lat=55.9196&lng=36.8642&from=${mskLocal(17, 12)}&to=${mskLocal(18, 12)}&step=3`);
    await client.getByRole("checkbox", { name: /Согласен с офертой/ }).check();
    await client.getByRole("button", { name: /^Оплатить/ }).click();
    await expect(client).toHaveURL(/\/pay\/sandbox\/sbx-/);
    await client.getByRole("button", { name: "Отказаться от оплаты" }).click();
    await expect(client.getByTestId("payment-failed")).toBeVisible();
    const second = sqlValue(`SELECT id FROM orders WHERE bath_id = '${bath.id}' ORDER BY created_at DESC LIMIT 1`);
    expect(second).not.toBe(orderId);
    expect(sqlValue(`SELECT status || '|' || cancel_reason FROM orders WHERE id = '${second}'`)).toBe("cancelled|payment_failed");
    expect(sqlValue(`SELECT count(*) FROM calendar_blocks WHERE order_id = '${second}'`)).toBe("0");
    expect(sqlValue(`SELECT p.status FROM payments p JOIN orders o ON o.payment_id = p.id WHERE o.id = '${second}'`)).toBe("canceled");

    // 5. Ежедневная сверка с платёжным сервисом: наши записи совпадают с состоянием у провайдера
    const sweep = await client.request.get("/api/cron/sweep?reconcile=1", { headers: { authorization: `Bearer ${CRON_SECRET}` } });
    expect(sweep.status()).toBe(200);
    const rec = (await sweep.json()).reconciled as { checked: number; mismatches: number };
    expect(rec.checked).toBeGreaterThanOrEqual(2);
    expect(rec.mismatches).toBe(0);

    // 6. Сверка ловит расхождение: подменяем списанную сумму в нашей записи — сверка должна это заметить
    const payId = sqlValue(`SELECT payment_id FROM orders WHERE id = '${orderId}'`);
    sql(`UPDATE payments SET captured = captured + 100 WHERE id = '${payId}'`);
    const bad = await client.request.get("/api/cron/sweep?reconcile=1", { headers: { authorization: `Bearer ${CRON_SECRET}` } });
    expect(((await bad.json()).reconciled as { mismatches: number }).mismatches).toBeGreaterThanOrEqual(1);
    sql(`UPDATE payments SET captured = captured - 100 WHERE id = '${payId}'`);
    await ctx.close();
    await bath.ctx.close();
  });

  test("сертификат: оплата через песочницу выпускает его, отказ — удаляет неоплаченный", async ({ browser }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.212" } });
    await ctx.addCookies([{ name: "gv-e2e-pay", value: "sandbox", url: "http://localhost:3100" }]);
    const page = await ctx.newPage();
    await login(page, randomPhone());
    await expect(page).toHaveURL(/\/account$/);
    const body = { amount: 5000, recipientName: "Оля", recipientPhone: randomPhone(), fromName: "Петя", message: "", emailTo: "buyer", email: null, sendAt: null, method: "card", consent: true };

    const ok = await call(page, "POST", "/api/certificates", body);
    expect(ok.status).toBe(201);
    const url = String(ok.data.confirmationUrl);
    expect(url).toMatch(/\/pay\/sandbox\/sbx-/);
    const code = String(ok.data.code);
    expect(sqlValue(`SELECT status FROM gift_certificates WHERE code = '${code}'`)).toBe("awaiting_payment");
    await page.goto(url);
    await page.getByRole("button", { name: "Оплатить (тестовая карта)" }).click();
    await expect(page).toHaveURL(/\/account\/certificates$/);
    expect(sqlValue(`SELECT status FROM gift_certificates WHERE code = '${code}'`)).toBe("sent");
    expect(sqlValue(`SELECT p.status FROM payments p JOIN gift_certificates c ON c.payment_id = p.id WHERE c.code = '${code}'`)).toBe("paid");

    const no = await call(page, "POST", "/api/certificates", { ...body, recipientPhone: randomPhone() });
    const noCode = String(no.data.code);
    await page.goto(String(no.data.confirmationUrl));
    await page.getByRole("button", { name: "Отказаться от оплаты" }).click();
    await expect(page).toHaveURL(/\/account\/certificates$/);
    expect(sqlValue(`SELECT count(*) FROM gift_certificates WHERE code = '${noCode}'`)).toBe("0");
    await ctx.close();
  });
});

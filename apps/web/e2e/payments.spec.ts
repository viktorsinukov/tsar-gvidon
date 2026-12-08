import { expect, test } from "@playwright/test";
import { call, login, mskLocal, publishedBath, randomPhone, sqlValue } from "./helpers";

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
    await ctx.close();
    await bath.ctx.close();
  });
});

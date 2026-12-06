import { expect, test } from "@playwright/test";
import { becomeOwner, call, lastCode, login, newConfirmedOrder, publishedBath, randomPhone, sql, sqlValue, uploadActPhotos } from "./helpers";

test.describe("Удаление аккаунта и защита доказательств", () => {
  test("удаление блокируется активным заказом; фото акта после отправки на подпись не удалить", async ({ browser }) => {
    test.setTimeout(180_000);
    const { id: bathId, owner } = await publishedBath(browser, `Баня-удаление ${Date.now()}`, "198.51.100.110");
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.111" } });
    const client = await ctx.newPage();
    const phone = randomPhone();
    await login(client, phone);
    await expect(client).toHaveURL(/\/account$/);
    const orderId = await newConfirmedOrder(client, owner, bathId, 12);

    await client.getByRole("button", { name: "Удалить аккаунт" }).click();
    await expect(client.getByTestId("form-error")).toContainText("незавершённые заказы");
    expect(sqlValue(`SELECT status FROM users WHERE phone = '+7${phone}'`)).toBe("active");

    // Владелец не может стереть фото акта, отправленного на подпись
    const act = await call(owner, "POST", `/api/orders/${orderId}/acts`, { stage: "handover", checks: { kit: { brooms: true } }, notes: "", decision: null });
    await uploadActPhotos(owner, act.data.id as string);
    const photoId = sqlValue(`SELECT id FROM media_files WHERE act_id = '${act.data.id as string}' LIMIT 1`);
    expect((await call(owner, "POST", `/api/acts/${act.data.id as string}/request-signature`)).status).toBe(200);
    expect((await call(owner, "DELETE", `/api/media/${photoId}`)).status).toBe(409);
    expect(sqlValue(`SELECT status FROM media_files WHERE id = '${photoId}'`)).toBe("ready");
  });

  test("удаление по коду: телефон, документы и фото стёрты, бани скрыты, вход тем же номером — новый аккаунт", async ({ browser }) => {
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.112" } });
    const page = await ctx.newPage();
    const phone = await becomeOwner(page);
    const bath = await call(page, "POST", "/api/owner/baths", { title: "Баня под удаление", type: "barrel" });
    expect(bath.status).toBe(201);
    const userId = sqlValue(`SELECT id FROM users WHERE phone = '+7${phone}'`);
    expect(userId).toMatch(/^[0-9a-f-]{36}$/);

    // Код входа был только что — сдвигаем его в прошлое вместо минуты ожидания паузы между SMS
    sql(`UPDATE otp_challenges SET created_at = created_at - interval '2 minutes' WHERE phone = '+7${phone}'`);

    // Неверный код — аккаунт на месте
    await page.goto("/account");
    await page.getByRole("button", { name: "Удалить аккаунт" }).click();
    await expect(page.getByLabel("Код из SMS для удаления")).toBeVisible();
    await page.getByLabel("Код из SMS для удаления").fill("000000");
    await page.getByRole("button", { name: "Удалить навсегда" }).click();
    await expect(page.getByTestId("form-error")).toBeVisible();

    await page.getByLabel("Код из SMS для удаления").fill(await lastCode(phone));
    await page.getByRole("button", { name: "Удалить навсегда" }).click();
    await expect(page).toHaveURL(/\/\?deleted=1$/);

    expect(sqlValue(`SELECT concat_ws('|', status, phone, coalesce(name, '-')) FROM users WHERE id = '${userId}'`)).toBe(`deleted|deleted:${userId}|-`);
    expect(sqlValue(`SELECT count(*) FROM sessions WHERE user_id = '${userId}'`)).toBe("0");
    expect(sqlValue(`SELECT status FROM baths WHERE id = '${bath.data.id as string}'`)).toBe("hidden");
    expect(sqlValue(`SELECT count(*) FROM consents WHERE user_id = '${userId}' AND revoked_at IS NULL`)).toBe("0");
    expect((await call(page, "GET", "/api/me")).status).toBe(401);

    // Тот же номер — новый пустой аккаунт
    sql(`UPDATE otp_challenges SET created_at = created_at - interval '2 minutes' WHERE phone = '+7${phone}'`);
    await login(page, phone);
    await expect(page).toHaveURL(/\/account$/);
    const newId = sqlValue(`SELECT id FROM users WHERE phone = '+7${phone}'`);
    expect(newId).not.toBe(userId);
    expect(sqlValue(`SELECT count(*) FROM baths WHERE owner_id = '${newId}'`)).toBe("0");
  });
});

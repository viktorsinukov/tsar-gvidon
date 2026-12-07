import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { SMS_FILE } from "../playwright.config";
import { call, iso, login, mskLocal, publishedBath, randomPhone, sqlValue } from "./helpers";

async function smsTo(phone10: string, contains: string): Promise<number> {
  const text = await readFile(SMS_FILE, "utf8").catch(() => "");
  return text
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { phone: string; text: string })
    .filter((m) => m.phone === `+7${phone10}` && m.text.includes(contains)).length;
}

test.describe("Настройки уведомлений", () => {
  test("владелец отключает SMS о заявках, клиент — SMS о статусе; предупреждение при отключении всех каналов", async ({ browser }) => {
    test.setTimeout(150_000);
    const { id: bathId, owner } = await publishedBath(browser, `Баня-уведомления ${Date.now()}`, "198.51.100.230");
    const ownerPhone = sqlValue(`SELECT substr(phone, 3) FROM users WHERE id = (SELECT owner_id FROM baths WHERE id = '${bathId}')`);

    await owner.goto("/account");
    await owner.getByTestId("notify-settings-link").click();
    await expect(owner).toHaveURL(/\/account\/notifications$/);
    await owner.getByLabel("Новые заявки на мои бани: SMS").uncheck();
    await owner.getByRole("button", { name: "Сохранить настройки" }).click();
    await expect(owner.getByTestId("notify-message")).toHaveText("Сохранено.");
    // Все каналы новых заявок выключены — предупреждение
    await owner.getByLabel("Новые заявки на мои бани: Telegram").uncheck();
    await owner.getByLabel("Новые заявки на мои бани: Браузер").uncheck();
    await expect(owner.getByTestId("notify-warning")).toBeVisible();
    await owner.getByLabel("Новые заявки на мои бани: Браузер").check();
    await expect(owner.getByTestId("notify-warning")).toHaveCount(0);
    await owner.getByRole("button", { name: "Сохранить настройки" }).click();
    await expect(owner.getByTestId("notify-message")).toHaveText("Сохранено.");
    expect(sqlValue(`SELECT array_to_string(notify_off, ',') FROM users WHERE phone = '+7${ownerPhone}'`)).toBe("new_order:sms,new_order:telegram");
    await owner.reload();
    await expect(owner.getByLabel("Новые заявки на мои бани: SMS")).not.toBeChecked();

    // Клиенту не показываются события владельцев; он отключает SMS о статусе
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.231" } });
    const client = await ctx.newPage();
    const clientPhone = randomPhone();
    await login(client, clientPhone);
    await expect(client).toHaveURL(/\/account$/);
    await client.goto("/account/notifications");
    await expect(client.getByTestId("notify-new_order")).toHaveCount(0);
    await client.getByLabel("Подтверждение и отказ по моим заказам: SMS").uncheck();
    await client.getByRole("button", { name: "Сохранить настройки" }).click();
    await expect(client.getByTestId("notify-message")).toHaveText("Сохранено.");

    // Заявка → владельцу SMS не пришло; подтверждение → клиенту SMS не пришло
    const o = await call(client, "POST", "/api/orders", { bathId, deliveryAt: iso(mskLocal(33, 12)), pickupAt: iso(mskLocal(34, 12)), selfPickup: false, address: { text: "Истра", lat: 55.9196, lng: 36.8642 }, extras: [] });
    expect(o.status).toBe(201);
    const n = (await call(client, "GET", `/api/orders/${o.data.id as string}`)).data.number as number;
    expect((await call(owner, "POST", `/api/orders/${o.data.id as string}/confirm`)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 500));
    expect(await smsTo(ownerPhone, `Новая заявка №${n} `)).toBe(0);
    expect(await smsTo(clientPhone, `Заявка №${n} `)).toBe(0);

    // Неизвестные ключи отбрасываются сервером
    const r = await call(client, "PUT", "/api/me/notifications", { off: ["hack:sms", "chat:push"] });
    expect(r.data.off).toEqual(["chat:push"]);
  });
});

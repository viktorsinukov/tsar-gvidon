import { expect, test } from "@playwright/test";
import { call, iso, login, mskLocal, newConfirmedOrder, publishedBath, randomPhone, sqlValue } from "./helpers";

test.describe("Сводка владельца", () => {
  test("новая бронь со счётчиком, ближайшие выезды, загрузка, деньги, календарь на 14 дней", async ({ browser }) => {
    test.setTimeout(150_000);
    const { id: bathId, owner } = await publishedBath(browser, `Баня-сводка ${Date.now()}`, "198.51.100.190");
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.191" } });
    const client = await ctx.newPage();
    await login(client, randomPhone());
    await expect(client).toHaveURL(/\/account$/);
    const confirmedId = await newConfirmedOrder(client, owner, bathId, 3);
    const pending = await call(client, "POST", "/api/orders", { bathId, deliveryAt: iso(mskLocal(8, 12)), pickupAt: iso(mskLocal(10, 12)), selfPickup: false, address: { text: "Истра", lat: 55.9196, lng: 36.8642 }, extras: [] });
    expect(pending.status).toBe(201);
    const numbers = await Promise.all([confirmedId, pending.data.id as string].map(async (id) => (await call(client, "GET", `/api/orders/${id}`)).data.number as number));

    await owner.goto("/owner");
    await expect(owner.getByTestId("awaiting")).toContainText(`№${numbers[1]}`);
    await expect(owner.getByTestId("upcoming")).toContainText(`№${numbers[0]}`);
    const load = Number((await owner.getByTestId("kpi-load").textContent())!.replace(/\D/g, ""));
    expect(load).toBeGreaterThan(0);
    await expect(owner.getByTestId("kpi-period")).toContainText("₽");
    await expect(owner.getByTestId("kpi-payout")).toContainText("₽");
    await expect(owner.getByTestId("owner-tariff")).toContainText("комиссия");
    // Календарь: подтверждённая бронь — тёмная клетка, ожидающая — золотая
    const row = owner.getByTestId("calendar-row").first();
    await expect(row.locator('[data-cell="platform"]').first()).toBeVisible();
    await expect(row.locator('[data-cell="awaiting"]').first()).toBeVisible();
    await expect(owner.getByTestId("new-booking")).toContainText("НА ОТВЕТ");
    await owner.getByTestId("awaiting").getByRole("link").first().click();
    await expect(owner).toHaveURL(new RegExp(`/owner/orders/${pending.data.id as string}$`));
    await owner.goto("/owner");
    await owner.getByTestId("new-booking").getByRole("button", { name: "Подтвердить" }).click();
    await expect(owner.getByTestId("new-booking")).toHaveCount(0);
    expect(sqlValue(`SELECT status FROM orders WHERE id = '${pending.data.id as string}'`)).toBe("confirmed");
  });
});

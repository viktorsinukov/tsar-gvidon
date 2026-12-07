import { expect, test } from "@playwright/test";
import { call, iso, login, mskLocal, newConfirmedOrder, publishedBath, randomPhone } from "./helpers";

test.describe("Сводка владельца", () => {
  test("заявки на подтверждение, ближайшие заказы, загрузка и деньги периода", async ({ browser }) => {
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
    await owner.getByTestId("awaiting").getByRole("link").first().click();
    await expect(owner).toHaveURL(new RegExp(`/owner/orders/${pending.data.id as string}$`));
  });
});

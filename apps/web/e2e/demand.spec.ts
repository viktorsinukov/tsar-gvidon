import { expect, test } from "@playwright/test";
import { mskLocal, publishedBath } from "./helpers";

test.describe("Анализ спроса для владельцев", () => {
  test("поиски в городах владельца, пустые выдачи, свободные дни; до подключения — только итог", async ({ browser }) => {
    test.setTimeout(150_000);
    const { owner } = await publishedBath(browser, `Баня-спрос ${Date.now()}`, "198.51.100.200");

    // Клиенты ищут баню в Истре на одну дату; одна выдача пустая (слишком низкий бюджет)
    const guestCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.201" } });
    const guest = await guestCtx.newPage();
    const from = mskLocal(21, 12);
    const to = mskLocal(22, 12);
    const q = `addr=Истра&lat=55.9196&lng=36.8642&from=${from}&to=${to}`;
    await guest.goto(`/search?${q}`);
    await guest.goto(`/search?${q}&sort=distance`);
    await guest.goto(`/search?${q}&max=1`);
    expect(await guestCtx.cookies()).toEqual([]);

    // До подключения — только итог и предложение подключить
    await owner.goto("/owner/demand");
    await expect(owner.getByTestId("demand-teaser")).toContainText(/искали баню \d+ раз/);
    await owner.getByTestId("demand-enable").click();
    await expect(owner).toHaveURL(/\/owner\/services$/);
    await owner.getByRole("button", { name: "Подключить: Анализ спроса" }).click();
    await expect(owner.getByRole("button", { name: "Отключить: Анализ спроса" })).toBeVisible();

    await owner.goto("/owner/demand");
    expect(Number(await owner.getByTestId("demand-searches").textContent())).toBeGreaterThanOrEqual(3);
    expect(Number(await owner.getByTestId("demand-empty").textContent())).toBeGreaterThanOrEqual(1);
    const day = owner.locator(`[data-testid="demand-day"][data-date="${from.slice(0, 10)}"]`);
    await expect(day).toContainText("свободно");
    expect(Number((await day.locator("span").nth(2).textContent()) ?? "0")).toBeGreaterThanOrEqual(3);
  });
});

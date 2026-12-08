import { expect, test } from "@playwright/test";
import { mskLocal, publishedBath } from "./helpers";

test.describe("Карты на подложке OpenStreetMap", () => {
  test("поиск и карточка бани: метки, линия до адреса, зона доставки, масштаб", async ({ browser }) => {
    test.setTimeout(120_000);
    const title = `Баня на карте ${Date.now()}`;
    const { id, ctx: ownerCtx } = await publishedBath(browser, title, "198.51.100.230");
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.231" } });
    const page = await ctx.newPage();

    await page.goto(`/search?addr=Истра&lat=55.9196&lng=36.8642&from=${mskLocal(20, 12)}&to=${mskLocal(21, 12)}`);
    const map = page.getByTestId("search-map");
    await expect(map).toBeVisible();
    await expect(map.locator('img[src^="https://tile.openstreetmap.org/"]').first()).toBeAttached();
    // На карте — первые 12 бань выдачи с итоговой ценой на метке
    await expect(map.locator("a.pin").first()).toHaveAttribute("aria-label", /: \d[\d\s]* ₽$/);
    await expect(map).toContainText("участники OpenStreetMap");
    const before = await map.locator("img").first().getAttribute("src");
    await map.getByRole("button", { name: "Отдалить карту" }).click();
    await expect.poll(async () => map.locator("img").first().getAttribute("src")).not.toBe(before);
    await map.getByRole("button", { name: "Приблизить карту" }).click();
    await expect.poll(async () => map.locator("img").first().getAttribute("src")).toBe(before);

    await page.goto(`/baths/${id}?addr=Истра&lat=55.9196&lng=36.8642`);
    const zone = page.getByTestId("bath-zone-map");
    await expect(zone).toBeVisible();
    await expect(zone).toContainText("Истра");
    await ctx.close();
    await ownerCtx.close();
  });
});

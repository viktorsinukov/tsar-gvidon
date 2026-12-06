import { expect, test, type Page } from "@playwright/test";
import { login, mskLocal, publishedBath, randomPhone, staffIp, staffWith2FA } from "./helpers";

async function value(page: Page, key: string): Promise<number> {
  await page.goto("/admin/funnel?days=1");
  return Number((await page.getByTestId(`funnel-${key}`).getByTestId("value").textContent())!.replace(/\D/g, ""));
}

test.describe("Воронка в админке", () => {
  test("поиск, карточка и оформление считаются без cookies; боты не мешают", async ({ browser }) => {
    test.setTimeout(150_000);
    const { id: bathId } = await publishedBath(browser, `Баня-воронка ${Date.now()}`, "198.51.100.150");
    const adminCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const admin = await adminCtx.newPage();
    await staffWith2FA(admin, "admin");
    const before = { search: await value(admin, "search"), bath: await value(admin, "bath_view"), checkout: await value(admin, "checkout_view") };

    // Бот получает страницу как обычно (что он не считается — проверяют юнит-тесты фильтра)
    const bot = await browser.newContext({ userAgent: "Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)", extraHTTPHeaders: { "x-forwarded-for": "198.51.100.151" } });
    expect((await (await bot.newPage()).goto(`/baths/${bathId}`))?.status()).toBe(200);

    const guestCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.152" } });
    const guest = await guestCtx.newPage();
    const q = `addr=Истра&lat=55.9196&lng=36.8642&from=${mskLocal(16, 12)}&to=${mskLocal(17, 12)}`;
    await guest.goto(`/search?${q}`);
    await guest.goto(`/baths/${bathId}?${q}`);
    expect(await guestCtx.cookies()).toEqual([]); // никаких cookies для счётчика
    // Оформление открывается после входа
    await login(guest, randomPhone());
    await expect(guest).toHaveURL(/\/account$/);
    await guest.goto(`/checkout?bath=${bathId}&${q}`);
    await expect(guest).toHaveURL(/\/checkout\?/);

    expect(await value(admin, "search")).toBeGreaterThanOrEqual(before.search + 1);
    expect(await value(admin, "bath_view")).toBeGreaterThanOrEqual(before.bath + 1);
    expect(await value(admin, "checkout_view")).toBeGreaterThanOrEqual(before.checkout + 1);
    await expect(admin.getByTestId("losses")).toContainText("Владелец не ответил за 10 минут");
    await expect(admin.getByTestId("funnel-created")).toBeVisible();
  });
});

import { expect, test, type Browser } from "@playwright/test";
import { login, randomPhone, sqlValue, staffIp, staffWith2FA } from "./helpers";

/** Новый клиент: вход в своём браузере, ждём завершения регистрации. */
async function register(browser: Browser, ip: string, visit: string[]) {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip } });
  const page = await ctx.newPage();
  for (const path of visit) await page.goto(path);
  const phone = randomPhone();
  await login(page, phone);
  await expect(page).toHaveURL(/\/account$/);
  const id = sqlValue(`SELECT id FROM users WHERE phone = '+7${phone}'`);
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  return { ctx, page, id };
}

const bonus = (userId: string) => sqlValue(`SELECT coalesce(sum(amount), 0) FROM bonus_txs WHERE user_id = '${userId}'`);

/** Рекламные ссылки (решение 11.12.2026): по рекламе — 1 000 ₽ при регистрации; по приглашению — только пригласившему; не больше 1 000 ₽ на клиента. */
test.describe("Рекламные ссылки", () => {
  test("маркетинг создаёт ссылку → по ней 1 000 ₽ при регистрации; приглашённому — нет; выключенная ссылка без бонуса", async ({ browser }) => {
    test.setTimeout(150_000);
    const adminCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const admin = await adminCtx.newPage();
    const marketerPhone = await staffWith2FA(admin, "marketing");
    await admin.getByRole("link", { name: "Реклама" }).click();
    await expect(admin.getByTestId("ads-empty").or(admin.getByTestId("ads-table"))).toBeVisible();
    const title = `Директ ${Date.now()}`;
    await admin.getByLabel("Название кампании").fill(title);
    await admin.getByRole("button", { name: "Создать ссылку" }).click();
    const row = admin.getByTestId("ads-row").filter({ hasText: title });
    await expect(row).toBeVisible();
    const url = ((await row.getByTestId("ad-url").textContent()) ?? "").trim();
    const code = url.split("/a/").pop() ?? "";
    expect(code).toMatch(/^[a-z0-9]{8}$/);

    // По рекламе — 1 000 ₽ сразу при регистрации
    const adUser = await register(browser, "198.51.100.90", [`/a/${code}`]);
    await expect(adUser.page.getByTestId("bonus-balance")).toContainText(/1\s000\s₽/);
    expect(bonus(adUser.id)).toBe("100000");
    expect(sqlValue(`SELECT kind FROM bonus_txs WHERE user_id = '${adUser.id}'`)).toBe("ad_welcome");

    // Пришёл и по приглашению, и по рекламе — бонус не получает (его получит пригласивший после заказа)
    const refCode = sqlValue(`SELECT referral_code FROM users WHERE phone = '+7${marketerPhone}'`);
    const refUser = await register(browser, "198.51.100.91", [`/r/${refCode}`, `/a/${code}`]);
    expect(bonus(refUser.id)).toBe("0");
    expect(sqlValue(`SELECT (referred_by_id IS NOT NULL)::text || '|' || (ad_campaign_id IS NULL)::text FROM users WHERE id = '${refUser.id}'`)).toBe("true|true");

    // Выключенная ссылка — без бонуса
    await admin.reload();
    await admin.getByRole("button", { name: `Выключить: ${title}` }).click();
    await expect(admin.getByRole("button", { name: `Включить: ${title}` })).toBeVisible();
    const offUser = await register(browser, "198.51.100.92", [`/a/${code}`]);
    expect(bonus(offUser.id)).toBe("0");
    // Счётчик в админке: зарегистрировался один
    await expect(admin.getByTestId("ads-row").filter({ hasText: title })).toContainText("1 000 ₽");
    await admin.getByRole("button", { name: `Включить: ${title}` }).click();
    await expect(admin.getByRole("button", { name: `Выключить: ${title}` })).toBeVisible();

    // Ссылка для Директа ведёт на нужную страницу и передаёт метки UTM и yclid; чужие адреса — на главную
    const landing = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.93" } });
    const lp = await landing.newPage();
    await lp.goto(`/a/${code}?to=/korporativy&utm_source=yandex&utm_campaign=msk&yclid=42&evil=1`);
    await expect(lp).toHaveURL(/\/korporativy\?ad=1&utm_source=yandex&utm_campaign=msk&yclid=42$/);
    expect((await landing.cookies()).some((c) => c.name === "gv_ad")).toBe(true);
    await lp.goto(`/a/${code}?to=${encodeURIComponent("//evilcom")}`);
    await expect(lp).toHaveURL(/\/\?ad=1$/);

    for (const c of [adUser.ctx, refUser.ctx, offUser.ctx, adminCtx, landing]) await c.close();
  });
});

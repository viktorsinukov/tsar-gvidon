import { expect, test } from "@playwright/test";
import { grantStaff, login, randomPhone, staffIp, totp } from "./helpers";

test.describe("Админка: доступ из разрешённой сети", () => {
  test.use({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });

  test("сотрудник: настройка 2FA → вход → сводка, пользователи с масками, журнал", async ({ page }) => {
    const phone = randomPhone();
    await login(page, phone);
    await expect(page).toHaveURL(/\/account$/);
    grantStaff(phone, "admin");

    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/2fa\/setup$/);
    const secret = ((await page.getByTestId("totp-secret").textContent()) ?? "").replace(/\s/g, "");
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    const code = totp(secret);
    await page.getByLabel("Код из приложения").fill(code);
    await page.getByRole("button", { name: "Подтвердить" }).click();

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: "Сводка" })).toBeVisible();
    await expect(page.getByTestId("staff-roles")).toContainText("Администратор");

    // Тот же код второй раз не принимается (защита от повтора)
    const replay = await page.evaluate(async (c) => {
      const r = await fetch("/api/admin/2fa/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: c }) });
      return r.status;
    }, code);
    expect(replay).toBe(401);

    await page.getByRole("link", { name: "Пользователи" }).click();
    await expect(page.getByTestId("users-table")).toBeVisible();
    await expect(page.getByTestId("users-table")).toContainText(`+7 9•• •••-••-${phone.slice(-2)}`);
    expect(await page.content()).not.toContain(phone); // полного номера на странице нет

    await page.getByRole("link", { name: "Журнал действий" }).click();
    await expect(page.getByTestId("audit-table")).toContainText("2FA: подключено");
    await expect(page.getByTestId("audit-table")).toContainText("Выдана роль сотрудника");
    await expect(page.getByTestId("audit-table")).toContainText("Просмотр пользователей");
  });

  test("5 неверных кодов 2FA — блокировка на 15 минут", async ({ page }) => {
    const phone = randomPhone();
    await login(page, phone);
    await expect(page).toHaveURL(/\/account$/);
    grantStaff(phone, "support");
    await page.goto("/admin/2fa/setup");
    const secret = ((await page.getByTestId("totp-secret").textContent()) ?? "").replace(/\s/g, "");
    const good = totp(secret);
    const bad = good === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      await page.getByLabel("Код из приложения").fill(bad);
      await page.getByRole("button", { name: "Подтвердить" }).click();
      await expect(page.getByTestId("form-error")).toContainText("Неверный код");
    }
    await page.getByLabel("Код из приложения").fill(good);
    await page.getByRole("button", { name: "Подтвердить" }).click();
    await expect(page.getByTestId("form-error")).toContainText("Подождите 15 минут");
    await expect(page).toHaveURL(/\/admin\/2fa\/setup$/);
  });

  test("обычный пользователь админку не видит (404)", async ({ page }) => {
    await login(page, randomPhone());
    await expect(page).toHaveURL(/\/account$/);
    const res = await page.goto("/admin");
    expect(res?.status()).toBe(404);
    const api = await page.evaluate(async () => {
      const r = await fetch("/api/admin/2fa/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "123456" }) });
      return r.status;
    });
    expect(api).toBe(404);
  });

  test("без входа — на страницу входа", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe("Админка: подделанный X-Forwarded-For", () => {
  // Клиент подставил разрешённый адрес слева, прокси дописал настоящий справа — верим только правому
  test.use({ extraHTTPHeaders: { "x-forwarded-for": "127.0.0.1, 203.0.113.9" } });

  test("разрешённый адрес в начале заголовка не открывает админку", async ({ request }) => {
    expect((await request.get("/admin")).status()).toBe(404);
  });
});

test.describe("Админка: чужая сеть", () => {
  test.use({ extraHTTPHeaders: { "x-forwarded-for": "203.0.113.9" } });

  test("из неразрешённой сети админка не существует", async ({ request }) => {
    for (const path of ["/admin", "/admin/2fa", "/admin/users"]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });
});

import { expect, test } from "@playwright/test";
import { lastCode, login, randomPhone } from "./helpers";

test.describe("Вход по телефону (этап 1)", () => {
  test("новый пользователь: код → согласие → кабинет с маской телефона", async ({ page }) => {
    const phone = randomPhone();
    await login(page, phone);
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByTestId("masked-phone")).toHaveText(`+7 9•• •••-••-${phone.slice(-2)}`);
    await expect(page.getByTestId("active-role")).toContainText("Клиент");
  });

  test("без согласия новый пользователь не регистрируется, код не сгорает", async ({ page }) => {
    const phone = randomPhone();
    await login(page, phone, { consent: false, terms: false });
    await expect(page.getByTestId("form-error")).toContainText("согласие на обработку персональных данных");
    // Условий сервиса мало: согласие на ПДн — отдельный документ и отдельная галочка (156-ФЗ)
    await page.getByRole("checkbox", { name: /условия сервиса/ }).check();
    await page.getByRole("button", { name: "Войти" }).click();
    await expect(page.getByTestId("form-error")).toContainText("согласие на обработку персональных данных");
    await page.getByRole("checkbox", { name: /условия сервиса/ }).uncheck();
    await page.getByRole("checkbox", { name: /согласие на обработку/ }).check();
    await page.getByRole("button", { name: "Войти" }).click();
    await expect(page.getByTestId("form-error")).toContainText("примите условия сервиса");
    await page.getByRole("checkbox", { name: /условия сервиса/ }).check();
    await page.getByRole("button", { name: "Войти" }).click();
    await expect(page).toHaveURL(/\/account$/);
    // Отдельный документ согласия открывается по ссылке
    await page.goto("/legal/consent");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Согласие на обработку персональных данных");
  });

  test("повторный вход: согласие уже не нужно", async ({ page, context }) => {
    test.setTimeout(120_000);
    const phone = randomPhone();
    await login(page, phone);
    await expect(page).toHaveURL(/\/account$/);
    await context.clearCookies();
    // Новый код на тот же номер можно запросить не раньше чем через 60 секунд.
    await page.waitForTimeout(61_000);
    await login(page, phone, { consent: false, terms: false });
    await expect(page).toHaveURL(/\/account$/);
  });

  test("неверный код: после 5 попыток код блокируется", async ({ page }) => {
    const phone = randomPhone();
    await page.goto("/login");
    await page.getByLabel("Телефон").fill(phone);
    await page.getByRole("button", { name: "Получить код" }).click();
    const real = await lastCode(phone);
    const wrong = real === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      await page.getByLabel("Код из SMS").fill(wrong);
      await page.getByRole("button", { name: "Войти" }).click();
      await expect(page.getByTestId("form-error")).toBeVisible();
    }
    await page.getByLabel("Код из SMS").fill(real);
    await page.getByRole("button", { name: "Войти" }).click();
    await expect(page.getByTestId("form-error")).toContainText("Слишком много попыток");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("повторная отправка кода не раньше чем через 60 секунд", async ({ page, baseURL }) => {
    const phone = randomPhone();
    await page.goto("/login");
    await page.getByLabel("Телефон").fill(phone);
    await page.getByRole("button", { name: "Получить код" }).click();
    await expect(page.getByRole("button", { name: /Повторно через \d+ с/ })).toBeDisabled();
    // Сервер тоже не даёт обойти паузу запросом напрямую.
    const status = await page.evaluate(async (p) => {
      const r = await fetch("/api/auth/request-code", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone: p }),
      });
      return r.status;
    }, phone);
    expect(status).toBe(429);
    expect(baseURL).toBeTruthy();
  });

  test("неверный номер — понятная ошибка", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Телефон").fill("+7 495 123-45-67");
    await page.getByRole("button", { name: "Получить код" }).click();
    await expect(page.getByTestId("form-error")).toContainText("российский мобильный");
  });

  test("выход завершает сессию на сервере", async ({ page }) => {
    await login(page, randomPhone());
    await expect(page).toHaveURL(/\/account$/);
    await page.getByRole("button", { name: "Выйти" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/account");
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe("Роли", () => {
  test("нельзя переключиться на роль, которой нет", async ({ page }) => {
    await login(page, randomPhone());
    await expect(page).toHaveURL(/\/account$/);
    const status = await page.evaluate(async () => {
      const r = await fetch("/api/me/role", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role: "owner" }),
      });
      return r.status;
    });
    expect(status).toBe(403);
  });
});

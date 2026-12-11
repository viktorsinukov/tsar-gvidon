import { expect, test } from "@playwright/test";

// Формы недоступны, пока страница не подключилась (иначе ввод до загрузки теряется, а нажатие
// отправляет форму браузером и перезагружает страницу). Без JavaScript страница выглядит так же, как до подключения.
const forms: { path: string; field: string; button: RegExp | null }[] = [
  { path: "/", field: "Куда привезти", button: /Найти баню/ },
  { path: "/login", field: "Телефон", button: /Получить код/ },
  // Кнопка заявки и после загрузки ждёт галочку согласия — проверяем поле
  { path: "/korporativy", field: "Телефон", button: null },
];

test.describe("Формы не теряют ввод до загрузки страницы", () => {
  for (const f of forms) {
    test(`${f.path}: до подключения поля и кнопка недоступны, после — доступны`, async ({ browser, page }) => {
      const noJs = await browser.newContext({ javaScriptEnabled: false });
      const raw = await noJs.newPage();
      await raw.goto(f.path);
      if (f.button) await expect(raw.getByRole("button", { name: f.button }).first()).toBeDisabled();
      await expect(raw.getByLabel(f.field).first()).toBeDisabled();
      await noJs.close();

      await page.goto(f.path);
      if (f.button) await expect(page.getByRole("button", { name: f.button }).first()).toBeEnabled();
      await expect(page.getByLabel(f.field).first()).toBeEditable();
    });
  }
});

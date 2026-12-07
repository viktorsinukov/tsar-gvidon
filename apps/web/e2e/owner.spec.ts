import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { becomeOwner, login, randomPhone, staffIp, staffWith2FA } from "./helpers";

// Отдельный «адрес» для лимитов SMS-кодов, чтобы тесты владельца не делили лимит с остальными.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.20" } });

async function photo(color: string) {
  return sharp({ create: { width: 1200, height: 800, channels: 3, background: color } }).jpeg().toBuffer();
}

async function createDraft(page: Page, title: string) {
  await page.getByRole("link", { name: "Мои бани" }).click();
  await page.getByRole("button", { name: "+ Добавить баню" }).click();
  await page.getByLabel("Название бани").fill(title);
  await page.getByLabel("Тип").selectOption("barrel");
  await page.getByRole("button", { name: "Создать черновик" }).click();
  await expect(page).toHaveURL(/\/owner\/baths\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop() as string;
}

async function saveStep(page: Page) {
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByTestId("wizard-message")).toBeVisible();
}

test.describe("Этап 2: владелец заводит баню, модератор публикует", () => {
  test("полный путь: подключение → мастер из 5 шагов → отклонение с причиной → исправление → публикация", async ({ page, browser }) => {
    test.setTimeout(180_000);
    await becomeOwner(page);
    await expect(page.getByText("Профиль на проверке")).toBeVisible();
    const bathId = await createDraft(page, "Бочка у озера");

    // Пустой черновик отправить нельзя — видно, чего не хватает
    await expect(page.getByTestId("missing-list")).toContainText("минимум 3 фото");
    await expect(page.getByRole("button", { name: "Отправить на модерацию" })).toBeDisabled();

    // Шаг 1: основное, фото, цены, почасовая
    await page.getByLabel("Описание").fill("Кедровая бочка на 6 человек, дровяная печь, панорамное окно.");
    await page.getByLabel("Аренда на 1 сутки").fill("10000");
    await page.getByLabel("Аренда на 2 суток").fill("9000");
    await page.getByLabel("Аренда от 3 суток").fill("7000");
    await page.getByLabel("Почасовая аренда").check();
    await page.getByLabel("Минимальный заказ, ч").selectOption("3");
    await page.getByLabel("Цена пакета, ₽").fill("4500");
    await page.getByLabel("Доп. час, ₽").fill("1200");
    await page.getByLabel("Час с 5-го по 12-й").fill("800");
    await saveStep(page);
    await expect(page.getByTestId("wizard-message")).toContainText("Почасовая дороже суток с 10 ч");

    await page.locator('input[type="file"]').setInputFiles([
      { name: "1.jpg", mimeType: "image/jpeg", buffer: await photo("#15263b") },
      { name: "2.jpg", mimeType: "image/jpeg", buffer: await photo("#c9962f") },
      { name: "3.jpg", mimeType: "image/jpeg", buffer: await photo("#7a4a2a") },
    ]);
    await expect(page.getByTestId("photos").locator("img")).toHaveCount(3, { timeout: 20_000 });

    // Шаг 2: что внутри
    await page.getByRole("button", { name: "2. Что внутри" }).click();
    await page.getByLabel("Год выпуска").fill("2023");
    await page.getByLabel("Вместимость, чел.").fill("6");
    await page.getByLabel("Материал").fill("кедр");
    await page.getByLabel("Парная + предбанник").check();
    await page.getByLabel("Печь", { exact: true }).check();
    await page.getByLabel("Печь: уточнение").fill("дровяная");
    await saveStep(page);
    await expect(page.getByTestId("wizard-message")).toHaveText("Сохранено");

    // Шаг 3: комплект
    await page.getByRole("button", { name: "3. Комплект" }).click();
    await page.getByLabel("Веник: сколько").fill("4 шт");
    await page.getByLabel("Дрова: сколько").fill("2 мешка");
    await page.getByLabel("Дрова: уточнение").fill("берёзовые");
    await saveStep(page);

    // Шаг 4: правила
    await page.getByRole("button", { name: "4. Правила" }).click();
    await expect(page.getByText("Правило отмены — единое для всех бань")).toBeVisible();
    await page.getByLabel("Залог, ₽").fill("10000");
    await page.getByLabel("Сумма за уборку, ₽").fill("2000");
    await page.getByLabel("Правила бани").fill("Не курить внутри.");
    await saveStep(page);

    // Шаг 5: доставка
    await page.getByRole("button", { name: "5. Доставка" }).click();
    await page.getByLabel("Адрес стоянки").fill("Московская обл., Истра, ул. Лесная, 12");
    await page.getByLabel("Широта").fill("55.9167");
    await page.getByLabel("Долгота").fill("36.86");
    await page.getByLabel("Радиус доставки, км").fill("50");
    await page.getByLabel("Бесплатно, км").fill("10");
    await page.getByLabel("Цена км, ₽").fill("45");
    await page.getByLabel("Ночная надбавка, ₽").fill("1000");
    await saveStep(page);
    await expect(page.getByTestId("wizard-message")).toHaveText("Сохранено");

    // Всё заполнено → отправка
    await expect(page.getByTestId("missing-list")).toHaveCount(0);
    await page.getByRole("button", { name: "Отправить на модерацию" }).click();
    await expect(page.getByTestId("bath-status")).toHaveText("На модерации");

    // Модератор
    const admin = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const mod = await admin.newPage();
    await staffWith2FA(mod, "moderator");
    await mod.getByRole("link", { name: "Модерация" }).click();
    await mod.getByTestId("moderation-queue").getByRole("link", { name: "Бочка у озера" }).click();
    await expect(mod.getByTestId("moderation-photos").locator("img")).toHaveCount(3);
    await expect(mod.getByText("ИНН 500100732259")).toBeVisible();

    await mod.getByRole("button", { name: "Отклонить" }).click();
    await expect(mod.getByTestId("form-error")).toContainText("причину");
    await mod.getByLabel("Причина отклонения").fill("Добавьте фото предбанника");
    await mod.getByRole("button", { name: "Отклонить" }).click();
    await expect(mod).toHaveURL(/\/admin\/moderation$/);

    // Владелец видит причину, исправляет и отправляет снова
    await page.reload();
    await expect(page.getByTestId("bath-status")).toHaveText("Отклонена");
    await expect(page.getByText("Модератор: Добавьте фото предбанника")).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles([{ name: "4.jpg", mimeType: "image/jpeg", buffer: await photo("#2f5d50") }]);
    await expect(page.getByTestId("photos").locator("img")).toHaveCount(4, { timeout: 20_000 });
    await page.getByRole("button", { name: "Отправить на модерацию" }).click();
    await expect(page.getByTestId("bath-status")).toHaveText("На модерации");

    await mod.goto(`/admin/moderation/${bathId}`);
    await mod.getByRole("button", { name: "Опубликовать" }).click();
    await expect(mod).toHaveURL(/\/admin\/moderation$/);
    await expect(mod.getByText("Очередь пуста").or(mod.getByTestId("moderation-queue"))).toBeVisible();

    // Опубликовано, партнёр проверен
    await page.goto("/owner/baths");
    await expect(page.getByTestId("baths-list")).toContainText("Опубликована");
    await expect(page.getByText("Профиль на проверке")).toHaveCount(0);

    // Журнал действий фиксирует решения
    await mod.goto("/admin/audit");
    await expect(mod.getByTestId("audit-table")).toContainText("Баня опубликована");
    await expect(mod.getByTestId("audit-table")).toContainText("Баня отклонена");
    await admin.close();
  });

  test("календарь: закрыть даты, запрет пересечения, снять отметку; платные допы", async ({ page }) => {
    await becomeOwner(page);
    await createDraft(page, "Квадро в лесу");

    await page.getByRole("link", { name: "Календарь" }).click();
    await page.getByRole("button", { name: "Отметить «занято»" }).click();
    const d = new Date(Date.now() + 40 * 86_400_000);
    const day = (n: number) => new Date(d.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    await page.getByLabel("С", { exact: true }).fill(day(0));
    await page.getByLabel("По (включительно)").fill(day(2));
    await page.getByLabel("Заметка").fill("ремонт печи");
    await page.getByRole("button", { name: "Добавить" }).click();
    await expect(page.getByTestId("calendar-message")).toHaveText("Даты закрыты");
    await expect(page.getByTestId("calendar-blocks")).toContainText("ремонт печи");

    await page.getByLabel("Что отметить").selectOption("own_order");
    await page.getByLabel("С", { exact: true }).fill(day(2));
    await page.getByLabel("По (включительно)").fill(day(3));
    await page.getByRole("button", { name: "Добавить" }).click();
    await expect(page.getByTestId("calendar-message")).toHaveText("Эти даты уже заняты.");

    await page.getByLabel("С", { exact: true }).fill(day(3));
    await page.getByRole("button", { name: "Добавить" }).click();
    await expect(page.getByTestId("calendar-message")).toHaveText("Свой заказ добавлен");
    await expect(page.getByTestId("calendar-blocks").locator("li")).toHaveCount(2);

    await page.getByTestId("calendar-blocks").getByRole("button", { name: "Снять" }).first().click();
    await expect(page.getByTestId("calendar-blocks").locator("li")).toHaveCount(1);

    await page.goto("/owner/extras");
    await page.getByLabel("Категория").selectOption("brooms");
    await page.getByLabel("Название допа").fill("Берёзовый веник");
    await page.getByLabel("Цена, ₽").fill("500");
    await page.getByRole("button", { name: "Добавить доп" }).click();
    await expect(page.getByTestId("extras-list")).toContainText("Берёзовый веник");
    await expect(page.getByTestId("extras-list")).toContainText("500 ₽");
    await page.getByTestId("extras-list").getByRole("button", { name: "Скрыть" }).click();
    await expect(page.getByTestId("extras-list").getByRole("button", { name: "Показать" })).toBeVisible();
  });

  test("доступ: чужая баня — 404, не владелец — 403, модерация владельцу недоступна, неверный ИНН", async ({ page, browser }) => {
    await becomeOwner(page);
    const bathId = await createDraft(page, "Моя баня");

    const otherCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.21" } });
    const other = await otherCtx.newPage();
    await becomeOwner(other);
    const res = await other.evaluate(async (id) => {
      const get = await fetch(`/api/owner/baths/${id}`);
      const patch = await fetch(`/api/owner/baths/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ step: "rules", data: { deposit: 0, cleaningFee: 0, rules: "взлом" } }),
      });
      const submit = await fetch(`/api/owner/baths/${id}/submit`, { method: "POST" });
      const moderate = await fetch(`/api/admin/moderation/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision: "approve" }) });
      return [get.status, patch.status, submit.status, moderate.status];
    }, bathId);
    expect(res).toEqual([404, 404, 404, 404]);
    expect((await other.goto(`/owner/baths/${bathId}`))?.status()).toBe(404);
    await otherCtx.close();

    // Лишнее поле в шаге мастера отвергается
    const extra = await page.evaluate(async (id) => {
      const r = await fetch(`/api/owner/baths/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ step: "rules", data: { deposit: 0, cleaningFee: 0, rules: "", status: "published" } }),
      });
      return r.status;
    }, bathId);
    expect(extra).toBe(422);

    // Пользователь без роли владельца
    const plainCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.22" } });
    const plain = await plainCtx.newPage();
    await login(plain, randomPhone());
    await expect(plain).toHaveURL(/\/account$/);
    const created = await plain.evaluate(async () => {
      const r = await fetch("/api/owner/baths", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: "Чужая", type: "barrel" }) });
      return r.status;
    });
    expect(created).toBe(403);
    await plain.goto("/owner");
    await expect(plain).toHaveURL(/\/become-owner$/);
    await plain.getByLabel("Имя или название").fill("Пётр");
    await plain.getByLabel("Правовой статус").selectOption("llc");
    await plain.getByLabel("ИНН").fill("500100732259"); // 12 цифр для ООО — неверно
    await plain.getByRole("checkbox").check();
    await plain.getByRole("button", { name: "Подключиться" }).click();
    await expect(plain.getByTestId("form-error")).toContainText("Проверьте ИНН");
    await plainCtx.close();
  });
});

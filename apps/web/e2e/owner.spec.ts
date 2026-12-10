import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { becomeOwner, login, randomPhone, sqlValue, staffIp, staffWith2FA } from "./helpers";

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

test.describe("Этап 2: владелец заводит баню, модератор публикует", () => {
  test("полный путь: подключение → мастер из 4 шагов → отклонение с причиной → исправление → публикация", async ({ page, browser }) => {
    test.setTimeout(180_000);
    await becomeOwner(page);
    await expect(page.getByText("Профиль на проверке")).toBeVisible();
    const bathId = await createDraft(page, "Бочка у озера");

    // Мастер из 4 шагов по прототипам 6.1–6.4
    await expect(page.getByRole("heading", { name: "Новая баня" })).toBeVisible();
    // Пустой черновик отправить нельзя — на шаге 4 видно, чего не хватает, и ссылки на нужный шаг
    await page.goto(`${page.url()}?step=4`);
    await expect(page.getByTestId("missing-list")).toContainText("минимум 3 фото");
    await expect(page.getByRole("button", { name: "Отправить на проверку" })).toBeDisabled();
    await page.getByTestId("missing-list").getByRole("button", { name: "шаг 1" }).first().click();
    await expect(page.getByLabel("Год производства")).toBeVisible();
    await expect(page.getByTestId("wizard-switch").first()).toBeVisible();

    // Шаг 1: основное, цены, почасовая, окна, залог, база, фото
    await page.getByLabel("Год производства").fill("2023");
    await page.getByLabel("Длина, м").fill("4");
    await page.getByLabel("Вместимость").fill("6");
    await page.getByLabel("Прогрев, мин").fill("60");
    await page.getByLabel("Производитель").fill("Своё производство");
    await page.getByLabel("Вес с прицепом, кг").fill("1450");
    await page.getByLabel("Описание").fill("Кедровая бочка на 6 человек, дровяная печь, панорамное окно.");
    await page.getByLabel("Аренда на 1 сутки").fill("10000");
    await page.getByLabel("Аренда на 2 суток").fill("9000");
    await page.getByLabel("Аренда от 3 суток").fill("7000");
    await expect(page.getByTestId("day-calc")).toContainText("3 суток — 21 000 ₽");
    await page.getByRole("switch", { name: "⏱ Сдаю почасово" }).click();
    await page.getByRole("radio", { name: "Минимум 3 ч" }).click();
    for (let i = 0; i < 21; i++) await page.getByRole("button", { name: "Пакет: больше" }).click();
    await page.getByRole("button", { name: "Пакет: меньше" }).click();
    for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Доп. час: больше" }).click();
    await page.getByRole("button", { name: "Доп. час: меньше" }).click();
    await page.getByRole("button", { name: "Час от 5 ч: больше" }).click();
    await page.getByRole("button", { name: "Час от 5 ч: меньше" }).click();
    await expect(page.getByTestId("hour-calc")).toContainText("3 ч · пакет 3 ч");
    await page.getByRole("button", { name: "Привоз с: больше" }).click();
    await page.getByRole("button", { name: "Привоз с: меньше" }).click();
    await page.getByRole("button", { name: "Привоз до: меньше" }).click();
    await page.getByRole("button", { name: "Привоз до: больше" }).click();
    await page.getByRole("button", { name: "Забор с: меньше" }).click();
    await page.getByRole("button", { name: "Забор с: больше" }).click();
    await page.getByRole("button", { name: "Забор до: больше" }).click();
    await page.getByRole("button", { name: "Забор до: меньше" }).click();
    await page.getByRole("switch", { name: "🌙 Ночные заказы вне интервалов" }).click();
    await page.getByLabel("Залог, ₽").fill("10000");
    await page.getByLabel("Адрес базы").fill("Истра");
    await page.getByRole("option").getByRole("button", { name: /Истра/ }).first().click();
    await page.getByRole("button", { name: "Сохранить черновик" }).click();
    await expect(page.getByTestId("wizard-message")).toContainText("Сохранено");

    await page.locator('input[type="file"][accept^="image"]').setInputFiles([
      { name: "1.jpg", mimeType: "image/jpeg", buffer: await photo("#15263b") },
      { name: "2.jpg", mimeType: "image/jpeg", buffer: await photo("#c9962f") },
      { name: "3.jpg", mimeType: "image/jpeg", buffer: await photo("#7a4a2a") },
    ]);
    await expect(page.getByTestId("photos").locator("img")).toHaveCount(3, { timeout: 20_000 });
    await page.getByRole("button", { name: "Дальше — что внутри →" }).click();

    // Шаг 2: что внутри
    await page.getByLabel("Парная + предбанник").check();
    await page.getByLabel("Печь", { exact: true }).check();
    await page.getByLabel("Печь: уточнение").fill("дровяная");
    await page.getByRole("button", { name: "← Назад" }).click();
    await expect(page.getByLabel("Год производства")).toHaveValue("2023");
    await page.getByRole("button", { name: /Шаг 2: Что внутри/ }).click();
    await expect(page.getByLabel("Печь: уточнение")).toHaveValue("дровяная");
    await page.getByRole("button", { name: "Дальше — комплект и допы →" }).click();

    // Шаг 3: комплект и платные допы
    await page.getByLabel("Веник: сколько").fill("4 шт");
    await page.getByLabel("Дрова: сколько").fill("2 мешка");
    await page.getByLabel("Дрова: уточнение").fill("берёзовые");
    await page.getByRole("button", { name: "+ Добавить позицию" }).click();
    await page.getByLabel("Новая позиция: название").fill("Удлинитель");
    await page.getByLabel("Новая позиция: сколько").fill("25 м");
    await page.getByRole("checkbox", { name: /^Берёзовый/ }).check();
    await page.getByLabel("Берёзовый: цена").fill("550");
    await page.getByRole("button", { name: /Показать все/ }).click();
    await page.getByRole("checkbox", { name: /^Липовый/ }).check();
    await page.getByRole("button", { name: "Свернуть каталог" }).click();
    await page.getByRole("button", { name: "Дальше — правила и видео →" }).click();

    // Шаг 4: правила, уборка, видео, подарок за отзыв
    await expect(page.getByTestId("cancel-rule")).toContainText("Одинаково для всех бань");
    await page.getByRole("switch", { name: "Удерживать из залога, если баню сдали грязной" }).click();
    await page.getByLabel("Сумма за уборку, ₽").fill("2000");
    await page.getByRole("textbox", { name: "Правила бани" }).fill("Не курить внутри.");
    await page.getByRole("radio", { name: "Веники в подарок" }).click();
    await page.getByRole("radio", { name: "Без подарка" }).click();
    await page.getByRole("radio", { name: "Скидка 10 % на следующий заказ" }).click();
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(64)]);
    await page.getByLabel("Загрузить видео").setInputFiles({ name: "instr.mp4", mimeType: "video/mp4", buffer: mp4 });
    await expect(page.getByTestId("wizard-message")).toHaveText("Видео загружено");
    await expect(page.getByTestId("bath-video")).toBeVisible();
    await page.getByLabel("Безопасность: дверь, угли, дети").uncheck();

    // Всё заполнено → отправка на проверку
    await expect(page.getByTestId("missing-list")).toHaveCount(0);
    await page.getByRole("button", { name: "Отправить на проверку" }).click();
    await expect(page.getByTestId("bath-status")).toHaveText("На модерации");
    expect(sqlValue(`SELECT count(*) FROM owner_extras WHERE owner_id = (SELECT owner_id FROM baths WHERE id = '${bathId}') AND active`)).toBe("2");
    expect(sqlValue(`SELECT heat_minutes || '|' || manufacturer || '|' || review_gift || '|' || array_length(video_chapters, 1) FROM baths WHERE id = '${bathId}'`)).toBe("60|Своё производство|discount10|5");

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
    await page.getByRole("button", { name: /^Шаг 1:/ }).click();
    await page.locator('input[type="file"][accept^="image"]').setInputFiles([{ name: "4.jpg", mimeType: "image/jpeg", buffer: await photo("#2f5d50") }]);
    await expect(page.getByTestId("photos").locator("img")).toHaveCount(4, { timeout: 20_000 });
    await page.getByRole("button", { name: /Правила и видео/ }).click();
    await page.getByRole("button", { name: "Отправить на проверку" }).click();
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
    // Журнал действий фиксирует решения; модератор журнал не видит — его читает ответственный за ПД
    expect((await mod.goto("/admin/audit"))?.status()).toBe(404);
    const dpoCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const dpo = await dpoCtx.newPage();
    await staffWith2FA(dpo, "privacy");
    await dpo.goto("/admin/audit");
    await expect(dpo.getByTestId("audit-table")).toContainText("Баня опубликована");
    await expect(dpo.getByTestId("audit-table")).toContainText("Баня отклонена");
    await dpoCtx.close();
    await admin.close();
  });

  test("форма «Стать владельцем» не отправляется, пока страница не готова", async ({ page, browser }) => {
    // Вход в обычном браузере, затем та же сессия без JavaScript — так выглядит страница до подключения React
    await login(page, randomPhone());
    await expect(page).toHaveURL(/\/account$/);
    const noJs = await browser.newContext({
      javaScriptEnabled: false,
      storageState: await page.context().storageState(),
      extraHTTPHeaders: { "x-forwarded-for": "198.51.100.20" },
    });
    const raw = await noJs.newPage();
    await raw.goto("/become-owner");
    await expect(raw.getByRole("button", { name: "Подключиться" })).toBeDisabled();
    await expect(raw.getByLabel("ИНН")).toBeDisabled();
    await noJs.close();
    // С JavaScript — форма доступна
    await page.goto("/become-owner");
    await expect(page.getByRole("button", { name: "Подключиться" })).toBeEnabled();
    await expect(page.getByLabel("ИНН")).toBeEditable();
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

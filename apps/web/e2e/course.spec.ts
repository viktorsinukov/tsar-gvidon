import { expect, test } from "@playwright/test";
import { becomeOwner, call, login, randomPhone, staffIp, staffWith2FA } from "./helpers";

/** Мини-курс «Как приглашать гостей» (ТЗ, раздел 9): 4 урока с прогрессом; тексты правит маркетинг в админке. */
test.describe("Курс «Как приглашать гостей»", () => {
  test("владелец проходит уроки, прогресс сохраняется; маркетинг меняет текст; клиенту курс недоступен", async ({ browser }) => {
    test.setTimeout(120_000);
    const ownerCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.172" } });
    const owner = await ownerCtx.newPage();
    await becomeOwner(owner);
    await owner.goto("/owner/referral");
    const lessons = owner.getByTestId("course-lesson");
    await expect(lessons).toHaveCount(4);
    await expect(owner.getByTestId("course-progress")).toHaveText("Пройдено 0 из 4");
    await expect(lessons.nth(3)).toContainText("Чего делать нельзя");

    // Открыть урок и отметить пройденным
    await lessons.first().locator("summary").click();
    await expect(lessons.first()).toContainText("1 000 ₽");
    await owner.getByRole("button", { name: "Урок пройден: Как это работает" }).click();
    await expect(owner.getByTestId("course-progress")).toHaveText("Пройдено 1 из 4");
    await owner.reload();
    await expect(owner.getByTestId("course-progress")).toHaveText("Пройдено 1 из 4");
    await expect(lessons.first().locator("summary")).toContainText("✓");

    // Остальные три — курс пройден
    for (const i of [1, 2, 3]) {
      await lessons.nth(i).locator("summary").click();
      await lessons.nth(i).getByRole("button", { name: /^Урок пройден: / }).click();
    }
    await expect(owner.getByTestId("course-progress")).toHaveText("Пройдено 4 из 4");
    await expect(owner.getByTestId("course-finished")).toBeVisible();

    // Маркетинг правит заголовок второго урока владельцев — владелец видит новый
    const adminCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const admin = await adminCtx.newPage();
    await staffWith2FA(admin, "marketing");
    await admin.goto("/admin/course");
    const form = admin.getByTestId("course-owner").getByTestId("course-lesson-form").nth(1);
    const titleInput = form.getByLabel("Урок 2: заголовок");
    const original = await titleInput.inputValue();
    const fresh = `QR в бане ${Date.now() % 100000}`;
    await titleInput.fill(fresh);
    await form.getByRole("button", { name: `Сохранить: ${original}` }).click();
    await expect(form.getByRole("status")).toHaveText("Сохранено");
    await owner.reload();
    await expect(lessons.nth(1).locator("summary")).toContainText(fresh);
    // Слишком длинный заголовок не сохраняется: до 80 знаков
    const lessonId = await form.getAttribute("data-lesson-id");
    expect((await call(admin, "PATCH", `/api/admin/course/${lessonId}`, { title: "x".repeat(81), body: "текст" })).status).toBe(422);
    // Вернуть заголовок, чтобы не мешать другим проверкам
    await titleInput.fill(original);
    await form.getByRole("button", { name: `Сохранить: ${fresh}` }).click();
    await expect(form.getByRole("status")).toHaveText("Сохранено");

    // Поддержке раздел «Курс» не виден
    const supportCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
    const support = await supportCtx.newPage();
    await staffWith2FA(support, "support");
    await expect(support.getByRole("link", { name: "Курс" })).toHaveCount(0);
    expect((await support.goto("/admin/course"))?.status()).toBe(404);

    // Клиент не может отметить урок партнёрского курса
    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.173" } });
    const client = await clientCtx.newPage();
    await login(client, randomPhone());
    await expect(client).toHaveURL(/\/account$/);
    const anyLesson = await admin.getByTestId("course-owner").getByTestId("course-lesson-form").first().getAttribute("data-lesson-id");
    expect(anyLesson).toMatch(/^[0-9a-f-]{36}$/);
    expect((await call(client, "POST", `/api/course/${anyLesson}`, {})).status).toBe(404);
    await client.goto("/account/referral");
    await expect(client.getByTestId("course-lesson")).toHaveCount(0);

    for (const c of [ownerCtx, adminCtx, supportCtx, clientCtx]) await c.close();
  });
});

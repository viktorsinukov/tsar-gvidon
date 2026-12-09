import { test, expect, type Browser, type Page } from "@playwright/test";
import { staffIp, staffWith2FA } from "./helpers";

const CRM = "http://localhost:3300";

async function crmAs(browser: Browser, role: string): Promise<Page> {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
  const page = await ctx.newPage();
  await staffWith2FA(page, role);
  await page.goto("/admin");
  await page.getByTestId("open-crm").click();
  await expect(page).toHaveURL(`${CRM}/`);
  return page;
}

const mskDate = (offsetDays: number) => new Date(Date.now() + 3 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);

/** CRM этап 2: задачи в карточке сделки, просроченные — красным и счётчиком в шапке, выполнение — в историю. */
test("CRM: задачи и напоминания", async ({ browser }) => {
  const sales = await crmAs(browser, "sales");
  await sales.goto(`${CRM}/deals?p=corporate`);
  await sales.getByTestId("deal-new").click();
  const form = sales.getByTestId("deal-form");
  await form.getByLabel("Название сделки").fill("Корпоратив ООО «Ромашка»");
  await form.getByLabel("Имя или название").fill("Анна, HR");
  await form.getByLabel(/Есть согласие на обработку/).check();
  await sales.getByRole("button", { name: "Создать сделку" }).click();
  await expect(sales.getByTestId("deal-stage")).toHaveText("Заявка получена");
  const dealUrl = sales.url();

  // Вчерашний звонок — сразу просрочен
  const tf = sales.getByTestId("task-form");
  await tf.getByLabel("Задача").fill("Перезвонить по залогу");
  await tf.getByLabel("Дата").fill(mskDate(-1));
  await tf.getByLabel("Время").fill("15:00");
  await sales.getByTestId("task-add").click();
  await expect(sales.getByTestId("deal-tasks")).toContainText("Перезвонить по залогу");
  await expect(sales.getByTestId("overdue-badge")).toHaveText("1");

  // Завтрашняя встреча — в группе «Завтра»
  await tf.getByLabel("Что сделать").selectOption("Встреча");
  await tf.getByLabel("Задача").fill("Показать бани на базе");
  await sales.getByTestId("task-add").click();
  await expect(sales.getByTestId("deal-tasks")).toContainText("Показать бани на базе");

  await sales.getByRole("link", { name: /^Задачи/ }).click();
  await expect(sales.getByTestId("tasks-overdue")).toContainText("Перезвонить по залогу");
  await expect(sales.getByTestId("tasks-tomorrow")).toContainText("Показать бани на базе");

  // Выполнено: уходит из просроченных, счётчик пропадает, в истории сделки — запись
  await sales.getByTestId("tasks-overdue").getByTestId("task-done").click();
  await expect(sales.getByTestId("tasks-done")).toContainText("Перезвонить по залогу");
  await expect(sales.getByTestId("overdue-badge")).toHaveCount(0);
  await sales.goto(dealUrl);
  await expect(sales.getByTestId("deal-history")).toContainText("Выполнено: Звонок — Перезвонить по залогу");

  // Чужие задачи не видны
  const other = await crmAs(browser, "sales");
  await other.goto(`${CRM}/tasks`);
  await expect(other.getByTestId("tasks-tomorrow")).not.toContainText("Показать бани на базе");
});

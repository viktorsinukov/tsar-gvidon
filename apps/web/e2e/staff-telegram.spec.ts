import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { CRON_SECRET, TG_FILE, TG_SECRET } from "../playwright.config";
import { login, randomPhone, sql, staffIp, staffWith2FA } from "./helpers";

const CRM = "http://localhost:3300";

async function tgSent(chatId: number, contains: string): Promise<boolean> {
  for (let i = 0; i < 40; i++) {
    const lines = (await readFile(TG_FILE, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    if (lines.some((l) => l.includes(`"chat_id":"${chatId}"`) && l.includes(contains))) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

/** Сотрудник привязывает Telegram в админке и получает напоминания о задачах CRM и новые обращения. */
test("напоминания сотруднику в Telegram: задача за 15 минут и обращение, ждущее ответа", async ({ browser, request }) => {
  test.setTimeout(120_000);
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": staffIp() } });
  const staff = await ctx.newPage();
  await staffWith2FA(staff, "call_center");
  const chatId = 720_000_000 + Math.floor(Math.random() * 9_999_999);

  const card = staff.getByTestId("telegram-card");
  await expect(card).toContainText("Напоминания в Telegram");
  await card.getByRole("button", { name: "Подключить Telegram" }).click();
  const code = new URL((await staff.getByTestId("telegram-link").getAttribute("href"))!).searchParams.get("start")!;
  const hook = (text: string) =>
    request.post("/api/telegram/webhook", { headers: { "x-telegram-bot-api-secret-token": TG_SECRET }, data: { update_id: Date.now(), message: { message_id: 1, chat: { id: chatId, type: "private" }, text } } });
  await hook(`/start ${code}`);
  expect(await tgSent(chatId, "уведомления подключены")).toBe(true);
  await staff.reload();
  await expect(staff.getByTestId("telegram-status")).toContainText("задачи CRM");
  // Текст от сотрудника — подсказка, а не обращение в поддержку
  await hook("привет");
  expect(await tgSent(chatId, "напоминания CRM")).toBe(true);

  // Задача через 10 минут → напоминание «через 15 минут»
  await staff.getByTestId("open-crm").click();
  await staff.goto(`${CRM}/tasks`);
  const soon = new Date(Date.now() + 3 * 3_600_000 + 10 * 60_000);
  const tf = staff.getByTestId("task-form");
  await tf.getByLabel("Задача").fill("Перезвонить турбазе «Сосны»");
  await tf.getByLabel("Дата").fill(soon.toISOString().slice(0, 10));
  await tf.getByLabel("Время").fill(soon.toISOString().slice(11, 16));
  await staff.getByTestId("task-add").click();
  await expect(staff.getByTestId("tasks-today").or(staff.getByTestId("tasks-tomorrow"))).toContainText("Сосны");

  // Обращение клиента, ждущее ответа 5 минут
  const cctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.160" } });
  const client = await cctx.newPage();
  const phone = randomPhone();
  await login(client, phone);
  await expect(client).toHaveURL(/\/account$/);
  await client.goto("/account/chats?support=1");
  sql(`INSERT INTO chat_messages (id, thread_id, author_id, text, source, created_at)
       SELECT gen_random_uuid(), t.id, u.id, 'Не приехала баня, что делать?', 'site', now() - interval '5 minutes'
       FROM chat_threads t JOIN chat_members m ON m.thread_id = t.id AND m.role = 'support_user' JOIN users u ON u.id = m.user_id
       WHERE u.phone = '+7${phone}'`);
  // Приветствие поддержки — раньше вопроса, иначе последним в чате будет оно
  sql(`UPDATE chat_messages SET created_at = now() - interval '10 minutes'
       WHERE author_id IS NULL AND thread_id IN (SELECT m.thread_id FROM chat_members m JOIN users u ON u.id = m.user_id WHERE m.role = 'support_user' AND u.phone = '+7${phone}')`);

  const sweep = await request.get("/api/cron/sweep", { headers: { authorization: `Bearer ${CRON_SECRET}` } });
  expect(sweep.status()).toBe(200);
  expect(await tgSent(chatId, "Через 15 минут")).toBe(true);
  expect(await tgSent(chatId, "Сосны")).toBe(true);
  expect(await tgSent(chatId, "Не приехала баня")).toBe(true);

  // Повторный обход не дублирует
  const before = (await readFile(TG_FILE, "utf8")).split("\n").filter((l) => l.includes(`"chat_id":"${chatId}"`)).length;
  await request.get("/api/cron/sweep", { headers: { authorization: `Bearer ${CRON_SECRET}` } });
  const after = (await readFile(TG_FILE, "utf8")).split("\n").filter((l) => l.includes(`"chat_id":"${chatId}"`)).length;
  expect(after).toBe(before);
  await ctx.close();
  await cctx.close();
});

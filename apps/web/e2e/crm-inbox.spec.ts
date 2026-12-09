import { readFile } from "node:fs/promises";
import { test, expect, type Browser, type Page } from "@playwright/test";
import { CRON_SECRET, TG_FILE, TG_SECRET } from "../playwright.config";
import { becomeOwner, call, login, randomPhone, sql, sqlValue, staffIp, staffWith2FA } from "./helpers";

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

async function tgSent(chatId: number, contains: string): Promise<boolean> {
  for (let i = 0; i < 40; i++) {
    const lines = (await readFile(TG_FILE, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    if (lines.some((l) => l.includes(`"chat_id":"${chatId}"`) && l.includes(contains))) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

/** CRM этап 3: обращения в поддержку с сайта и из Telegram — в одной ленте, ответ доходит пользователю. */
test.describe("CRM: единый ящик", () => {
  test("вопрос из чата сайта → «Входящие» поддержки → ответ виден в чате пользователя", async ({ browser }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.140" } });
    const client = await ctx.newPage();
    const phone = randomPhone();
    await login(client, phone);
    await expect(client).toHaveURL(/\/account$/);
    await client.goto("/account/chats?support=1");
    const threadId = sqlValue(`SELECT t.id FROM chat_threads t JOIN chat_members m ON m.thread_id = t.id AND m.role = 'support_user' JOIN users u ON u.id = m.user_id WHERE u.phone = '+7${phone}'`);
    expect((await call(client, "POST", `/api/chats/${threadId}/messages`, { text: "Где мой залог за прошлую аренду?" })).status).toBeLessThan(300);

    const support = await crmAs(browser, "support");
    // У поддержки — входящие, но не сделки продаж
    await expect(support.getByRole("link", { name: "Сделки" })).toHaveCount(0);
    await support.getByRole("link", { name: /^Входящие/ }).click();
    const item = support.getByTestId("inbox-list").locator("li", { hasText: "Где мой залог" });
    await expect(item).toContainText("ждёт");
    await item.getByRole("link").click();
    await expect(support.getByTestId("thread-messages")).toContainText("Где мой залог за прошлую аренду?");
    await support.getByRole("textbox", { name: "Ответ" }).fill("Залог вернули на карту, придёт в течение 3 рабочих дней");
    await support.getByTestId("reply-send").click();
    await expect(support.getByTestId("thread-messages")).toContainText("Залог вернули на карту");
    await support.getByTestId("thread-close").click();
    await expect(support.getByTestId("thread-close")).toHaveText("Открыть снова");
    expect(Number(sqlValue(`SELECT count(*) FROM audit_log WHERE action = 'crm.inbox.reply'`))).toBeGreaterThan(0);

    const msgs = await call(client, "GET", `/api/chats/${threadId}/messages`);
    expect(JSON.stringify(msgs.data)).toContain("Залог вернули на карту");
    await ctx.close();
  });

  test("вопрос боту в Telegram → «Входящие» → ответ уходит обратно в Telegram", async ({ browser, request }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.141" } });
    const owner = await ctx.newPage();
    const phone = await becomeOwner(owner);
    const chatId = 710_000_000 + Math.floor(Math.random() * 9_999_999);
    sql(`INSERT INTO telegram_chats (user_id, chat_id) SELECT id, ${chatId} FROM users WHERE phone = '+7${phone}'`);
    const hook = await request.post("/api/telegram/webhook", {
      headers: { "x-telegram-bot-api-secret-token": TG_SECRET },
      data: { update_id: Date.now(), message: { message_id: 1, chat: { id: chatId, type: "private" }, text: "Как поменять зону доставки?" } },
    });
    expect(hook.status()).toBe(200);
    expect(await tgSent(chatId, "Передали вопрос в поддержку")).toBe(true);

    const support = await crmAs(browser, "call_center");
    await support.goto(`${CRM}/inbox`);
    const item = support.getByTestId("inbox-list").locator("li", { hasText: "Как поменять зону доставки?" });
    await expect(item).toContainText("Telegram");
    await item.getByRole("link").click();
    await support.getByRole("textbox", { name: "Ответ" }).fill("Кабинет → Бани → Доставка, радиус меняется ползунком");
    await support.getByTestId("reply-send").click();
    await expect(support.getByTestId("thread-messages")).toContainText("радиус меняется ползунком");

    const sweep = await request.get("/api/cron/sweep", { headers: { authorization: `Bearer ${CRON_SECRET}` } });
    expect(sweep.status()).toBe(200);
    expect(await tgSent(chatId, "радиус меняется ползунком")).toBe(true);
    await ctx.close();
  });
});

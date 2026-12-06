import { readFile } from "node:fs/promises";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { TG_FILE, TG_SECRET } from "../playwright.config";
import { call, iso, login, mskLocal, publishedBath, randomPhone, sqlValue } from "./helpers";

interface Sent {
  method: string;
  payload: { chat_id?: string; text?: string; reply_markup?: { inline_keyboard: { text: string; callback_data: string }[][] } };
}

async function sentTo(chatId: number, after: number): Promise<Sent[]> {
  const text = await readFile(TG_FILE, "utf8").catch(() => "");
  return text
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Sent & { at: string })
    .filter((m) => m.payload.chat_id === String(chatId) && Date.parse(m.at) >= after);
}

async function lastTo(chatId: number, after: number, contains: string): Promise<Sent> {
  for (let i = 0; i < 40; i++) {
    const m = (await sentTo(chatId, after)).filter((x) => x.method === "sendMessage" && x.payload.text?.includes(contains)).at(-1);
    if (m) return m;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Нет сообщения «${contains}» в чат ${chatId}`);
}

let updateId = 1;
async function hook(request: APIRequestContext, body: Record<string, unknown>, secret = TG_SECRET) {
  return request.post("/api/telegram/webhook", { headers: { "x-telegram-bot-api-secret-token": secret }, data: { update_id: updateId++, ...body } });
}
const msg = (chatId: number, text: string) => ({ message: { message_id: 1, chat: { id: chatId, type: "private" }, text } });
const press = (chatId: number, data: string) => ({ callback_query: { id: String(Date.now()), data, message: { message_id: 7, chat: { id: chatId } } } });

test.describe("Telegram-бот для владельцев", () => {
  test("привязка по ссылке → заявка с кнопками → подтверждение в Telegram → «занято» → отключение", async ({ browser, request }) => {
    test.setTimeout(180_000);
    const started = Date.now() - 1000;
    const chatId = 700_000_000 + Math.floor(Math.random() * 99_999_999);
    const { id: bathId, owner } = await publishedBath(browser, `Баня-телеграм ${Date.now()}`, "198.51.100.120");

    // Без секрета вебхук недоступен
    expect((await hook(request, msg(chatId, "/start"), "wrong-secret-wrong-secret-wrong-secret!!")).status()).toBe(404);
    expect((await request.post("/api/telegram/webhook", { data: msg(chatId, "/start") })).status()).toBe(404);

    // Чат без привязки ничего не может
    expect((await hook(request, msg(chatId, "/busy"))).status()).toBe(200);
    await lastTo(chatId, started, "не привязан");

    // Ссылка из кабинета
    await owner.goto("/owner");
    await owner.getByTestId("telegram-card").getByRole("button", { name: "Подключить Telegram" }).click();
    const href = await owner.getByTestId("telegram-link").getAttribute("href");
    expect(href).toMatch(/^https:\/\/t\.me\/GvidonTestBot\?start=[A-Za-z0-9_-]{16}$/);
    const code = new URL(href!).searchParams.get("start")!;
    await hook(request, msg(chatId, `/start ${code}`));
    await lastTo(chatId, started, "уведомления подключены");
    // Код одноразовый
    await hook(request, msg(chatId + 1, `/start ${code}`));
    await lastTo(chatId + 1, started, "устарела");
    await owner.reload();
    await expect(owner.getByTestId("telegram-status")).toContainText("Подключено");

    // Новая заявка приходит с кнопками; телефона и адреса клиента в тексте нет
    const clientCtx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.121" } });
    const client = await clientCtx.newPage();
    const clientPhone = randomPhone();
    await login(client, clientPhone);
    await expect(client).toHaveURL(/\/account$/);
    const o = await call(client, "POST", "/api/orders", { bathId, deliveryAt: iso(mskLocal(13, 12)), pickupAt: iso(mskLocal(14, 12)), selfPickup: false, address: { text: "Истра, ул. Тайная, 7", lat: 55.9196, lng: 36.8642 }, extras: [] });
    expect(o.status).toBe(201);
    const orderId = o.data.id as string;
    const notice = await lastTo(chatId, started, "Новая заявка");
    expect(notice.payload.text).not.toContain(clientPhone);
    expect(notice.payload.text).not.toContain("Тайная");
    const buttons = notice.payload.reply_markup!.inline_keyboard[0]!;
    expect(buttons.map((b) => b.callback_data)).toEqual([`c:${orderId}`, `r:${orderId}`]);

    // Чужой чат не может нажать кнопку
    await hook(request, press(chatId + 2, `c:${orderId}`));
    expect(sqlValue(`SELECT status FROM orders WHERE id = '${orderId}'`)).toBe("awaiting_confirmation");

    // Подтверждение кнопкой; повторное нажатие — «уже обработана»
    await hook(request, press(chatId, `c:${orderId}`));
    await lastTo(chatId, started, "Заявка подтверждена");
    expect(sqlValue(`SELECT status FROM orders WHERE id = '${orderId}'`)).toBe("confirmed");
    await hook(request, press(chatId, `r:${orderId}`));
    await lastTo(chatId, started, "уже обработана");
    expect(sqlValue(`SELECT status FROM orders WHERE id = '${orderId}'`)).toBe("confirmed");

    // «Занято»: выбор бани → «Сегодня и завтра» → отметка в календаре
    await hook(request, msg(chatId, "/busy"));
    const pick = await lastTo(chatId, started, "Какая баня занята");
    expect(pick.payload.reply_markup!.inline_keyboard.flat().map((b) => b.callback_data)).toContain(`b:${bathId}`);
    await hook(request, press(chatId, `b:${bathId}`));
    await lastTo(chatId, started, "занята:");
    await hook(request, press(chatId, `d:${bathId}:2`));
    await lastTo(chatId, started, "закрыта для бронирования");
    expect(sqlValue(`SELECT count(*) FROM calendar_blocks WHERE bath_id = '${bathId}' AND note = 'Отмечено в Telegram'`)).toBe("1");
    // Повтор на те же даты — пересечение
    await hook(request, press(chatId, `d:${bathId}:1`));
    await lastTo(chatId, started, "уже есть бронь");

    // Отключение командой /stop
    await hook(request, msg(chatId, "/stop"));
    await lastTo(chatId, started, "Уведомления отключены");
    await owner.reload();
    await expect(owner.getByRole("button", { name: "Подключить Telegram" })).toBeVisible();
  });
});

import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { appendFile } from "node:fs/promises";
import { prisma } from "@gvidon/db";
import { BUSY_OPTIONS, busyRange, CHAT_PLACEHOLDER, filterContacts, formatRub, parseCallback, parseCommand } from "@gvidon/shared";
import { env } from "./env";
import { wants } from "./notifyPrefs";
import { confirmOrder, rejectOrder } from "./orders";

/**
 * Telegram-бот для владельцев (ТЗ 4.4): заявки с кнопками «Подтвердить / Отклонить» и «Занято».
 * Привязка — по одноразовой ссылке из кабинета; вебхук принимает только запросы с секретом.
 * В сообщения не попадают телефоны и адреса клиентов.
 */
type Keyboard = { text: string; callback_data: string }[][];

export function telegramEnabled(): boolean {
  return env().TELEGRAM_PROVIDER !== "off";
}

async function tg(method: string, payload: Record<string, unknown>): Promise<void> {
  const e = env();
  if (e.TELEGRAM_PROVIDER === "off") return;
  if (e.TELEGRAM_PROVIDER === "file") {
    await appendFile(e.TELEGRAM_FILE_PATH, JSON.stringify({ method, payload, at: new Date().toISOString() }) + "\n", { mode: 0o600 });
    return;
  }
  const res = await fetch(`https://api.telegram.org/bot${e.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) console.warn(JSON.stringify({ level: "warn", kind: "telegram", method, status: res.status }));
}

/** Сообщение в служебный чат команды (оповещения о сбоях). */
export async function sendOps(chatId: string, text: string) {
  await tg("sendMessage", { chat_id: chatId, text, disable_web_page_preview: true });
}

const send = (chatId: bigint | number, text: string, keyboard?: Keyboard) =>
  tg("sendMessage", { chat_id: chatId.toString(), text, ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}) });

const hashCode = (code: string) => createHash("sha256").update(`tg:${code}`).digest("hex");

/** Ссылка для привязки: код одноразовый, 15 минут, предыдущие коды пользователя сгорают. */
export async function createLinkUrl(userId: string): Promise<string> {
  const code = randomBytes(12).toString("base64url");
  await prisma.$transaction([
    prisma.telegramLinkCode.deleteMany({ where: { userId } }),
    prisma.telegramLinkCode.create({ data: { codeHash: hashCode(code), userId, expiresAt: new Date(Date.now() + 15 * 60_000) } }),
  ]);
  return `https://t.me/${env().TELEGRAM_BOT_USERNAME}?start=${code}`;
}

export async function unlink(userId: string) {
  await prisma.telegramChat.deleteMany({ where: { userId } });
}

export function webhookAuthorized(header: string | null): boolean {
  const secret = env().TELEGRAM_WEBHOOK_SECRET;
  if (!telegramEnabled() || secret.length < 32 || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

const HELP = "Я присылаю новые заявки — подтверждайте их кнопкой прямо здесь.\n\n/busy — отметить баню занятой (например, сдали мимо площадки)\n/stop — отключить уведомления\n\nВопрос в поддержку — просто напишите его сюда сообщением.";

const STAFF_HELP = "Сюда приходят напоминания CRM: задачи за 15 минут до срока и просроченные, новые обращения в поддержку. Отвечать на обращения — в CRM.\n\n/stop — отключить";

async function ownerOfChat(chatId: number) {
  const link = await prisma.telegramChat.findUnique({ where: { chatId: BigInt(chatId) }, select: { userId: true } });
  if (!link) return null;
  const role = await prisma.userRole.findUnique({ where: { userId_role: { userId: link.userId, role: "owner" } } });
  const user = await prisma.user.findUnique({ where: { id: link.userId }, select: { status: true } });
  return role && user?.status === "active" ? link.userId : null;
}

interface TgUpdate {
  message?: { chat: { id: number; type: string }; text?: string };
  callback_query?: { id: string; data?: string; message?: { chat: { id: number }; message_id: number } };
}

export async function handleUpdate(update: TgUpdate): Promise<void> {
  if (update.message?.text && update.message.chat.type === "private") return onMessage(update.message.chat.id, update.message.text);
  if (update.callback_query) return onCallback(update.callback_query);
}

async function onMessage(chatId: number, text: string) {
  const cmd = parseCommand(text);
  if (cmd.kind === "start" && cmd.code) {
    const row = await prisma.telegramLinkCode.findUnique({ where: { codeHash: hashCode(cmd.code) } });
    if (!row || row.expiresAt < new Date()) return send(chatId, "Ссылка устарела. Получите новую в кабинете владельца: «Уведомления в Telegram».");
    await prisma.$transaction([
      prisma.telegramLinkCode.deleteMany({ where: { userId: row.userId } }),
      prisma.telegramChat.deleteMany({ where: { OR: [{ userId: row.userId }, { chatId: BigInt(chatId) }] } }),
      prisma.telegramChat.create({ data: { userId: row.userId, chatId: BigInt(chatId) } }),
    ]);
    return send(chatId, `Готово, уведомления подключены.\n\n${HELP}`);
  }
  // Привязанный пользователь: владелец (заявки, /busy, вопросы в поддержку) или сотрудник (напоминания CRM)
  const link = await prisma.telegramChat.findUnique({ where: { chatId: BigInt(chatId) }, select: { userId: true, user: { select: { status: true } } } });
  if (!link || link.user.status !== "active") return send(chatId, "Этот чат не привязан к кабинету. Откройте кабинет владельца → «Уведомления в Telegram» и нажмите ссылку.");
  if (cmd.kind === "stop") {
    await unlink(link.userId);
    return send(chatId, "Уведомления отключены. Подключить снова можно в кабинете.");
  }
  const ownerId = await ownerOfChat(chatId);
  if (!ownerId) return send(chatId, STAFF_HELP);
  if (cmd.kind === "busy") {
    const baths = await prisma.bath.findMany({ where: { ownerId, status: "published" }, select: { id: true, title: true }, orderBy: { createdAt: "asc" }, take: 20 });
    if (baths.length === 0) return send(chatId, "Нет опубликованных бань.");
    return send(chatId, "Какая баня занята?", baths.map((b) => [{ text: b.title.slice(0, 60), callback_data: `b:${b.id}` }]));
  }
  // Обычный текст (не команда) — вопрос в поддержку: попадает в чат поддержки пользователя и в «Входящие» CRM
  if (!text.trim().startsWith("/")) {
    const { supportThread } = await import("./chats");
    const threadId = await supportThread(ownerId);
    const f = filterContacts(text.slice(0, 4000));
    await prisma.chatMessage.create({ data: { threadId, authorId: ownerId, text: f.text || CHAT_PLACEHOLDER, filtered: f.filtered, source: "telegram" } });
    return send(chatId, "Передали вопрос в поддержку — ответ придёт сюда и в чат на сайте. Мы на связи с 9:00 до 23:00.");
  }
  return send(chatId, HELP);
}

/**
 * Ответы поддержки из CRM — в Telegram тем, кто писал из бота (за последние 14 дней).
 * Запускается каждую минуту из /api/cron/sweep; каждое сообщение пересылается один раз.
 */
export async function forwardSupportReplies(): Promise<number> {
  if (!telegramEnabled()) return 0;
  const replies = await prisma.chatMessage.findMany({
    where: { source: "crm", tgSentAt: null, createdAt: { gt: new Date(Date.now() - 86_400_000) } },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: { id: true, text: true, threadId: true, thread: { select: { members: { where: { role: "support_user" }, select: { userId: true } } } } },
  });
  let sent = 0;
  for (const r of replies) {
    const userId = r.thread.members[0]?.userId;
    const link = userId ? await prisma.telegramChat.findUnique({ where: { userId }, select: { chatId: true } }) : null;
    const viaTelegram = userId ? await prisma.chatMessage.count({ where: { threadId: r.threadId, authorId: userId, source: "telegram", createdAt: { gt: new Date(Date.now() - 14 * 86_400_000) } } }) : 0;
    // Помечаем в любом случае: не пересылать позже то, что не должно уйти в Telegram
    const claimed = await prisma.chatMessage.updateMany({ where: { id: r.id, tgSentAt: null }, data: { tgSentAt: new Date() } });
    if (claimed.count === 0 || !link || viaTelegram === 0) continue;
    await send(link.chatId, `Поддержка «Царь Гвидон»:\n${r.text}`);
    sent++;
  }
  return sent;
}

async function onCallback(q: NonNullable<TgUpdate["callback_query"]>) {
  const answer = (text: string) => tg("answerCallbackQuery", { callback_query_id: q.id, text });
  const chatId = q.message?.chat.id;
  const action = q.data ? parseCallback(q.data) : null;
  if (!chatId || !action) return answer("Не понял кнопку.");
  const ownerId = await ownerOfChat(chatId);
  if (!ownerId) return answer("Чат не привязан к кабинету.");

  if (action.kind === "confirm" || action.kind === "reject") {
    const r = action.kind === "confirm" ? await confirmOrder(action.orderId, ownerId) : await rejectOrder(action.orderId, ownerId, "Отклонено владельцем в Telegram");
    const text = r === true ? (action.kind === "confirm" ? "✅ Заявка подтверждена." : "❌ Заявка отклонена.") : r === "too_late" ? "Время на ответ вышло — заявка снята." : r === "wrong_status" ? "Заявка уже обработана." : "Заявка не найдена.";
    await answer(text);
    if (q.message) await tg("editMessageReplyMarkup", { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } });
    return send(chatId, text);
  }
  if (action.kind === "bath") {
    const bath = await prisma.bath.findFirst({ where: { id: action.bathId, ownerId }, select: { title: true } });
    if (!bath) return answer("Баня не найдена.");
    await answer(bath.title);
    return send(chatId, `«${bath.title}» занята:`, [BUSY_OPTIONS.map((o) => ({ text: o.label, callback_data: `d:${action.bathId}:${o.days}` }))]);
  }
  const bath = await prisma.bath.findFirst({ where: { id: action.bathId, ownerId }, select: { title: true } });
  if (!bath) return answer("Баня не найдена.");
  const { startsAt, endsAt } = busyRange(new Date(), action.days);
  try {
    await prisma.calendarBlock.create({ data: { bathId: action.bathId, kind: "own_order", startsAt, endsAt, note: "Отмечено в Telegram" } });
  } catch (e) {
    if (e instanceof Error && e.message.includes("calendar_blocks_no_overlap")) {
      await answer("На эти даты уже есть бронь или отметка.");
      return send(chatId, "Не получилось: на эти даты уже есть бронь или отметка. Проверьте календарь в кабинете.");
    }
    throw e;
  }
  await answer("Отмечено");
  const until = new Date(endsAt.getTime() - 1).toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "long" });
  return send(chatId, `«${bath.title}» закрыта для бронирования по ${until} включительно. Снять отметку — в календаре кабинета.`);
}

/** Сообщение сотруднику (напоминания CRM). Без телефонов и адресов клиентов. */
export async function sendToUser(userId: string, text: string): Promise<boolean> {
  const link = await prisma.telegramChat.findUnique({ where: { userId }, select: { chatId: true } });
  if (!link) return false;
  await send(link.chatId, text);
  return true;
}

/** Новая заявка — владельцу в Telegram с кнопками (вдобавок к SMS). */
export async function notifyNewOrder(orderId: string): Promise<void> {
  if (!telegramEnabled()) return;
  const o = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true, number: true, deliveryAt: true, pickupAt: true, orderTotal: true, selfPickup: true, bath: { select: { title: true, ownerId: true } } } });
  if (!o) return;
  const chat = await prisma.telegramChat.findUnique({ where: { userId: o.bath.ownerId } });
  if (!chat || !(await wants(o.bath.ownerId, "new_order", "telegram"))) return;
  const when = (d: Date) => d.toLocaleString("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const text = `Новая заявка №${o.number} на «${o.bath.title}»\n${when(o.deliveryAt)} — ${when(o.pickupAt)}${o.selfPickup ? ", самовывоз" : ", с доставкой"}\nСумма: ${formatRub(o.orderTotal)}\n\nОтветьте в течение 10 минут.`;
  await send(chat.chatId, text, [
    [
      { text: "✅ Подтвердить", callback_data: `c:${o.id}` },
      { text: "❌ Отклонить", callback_data: `r:${o.id}` },
    ],
  ]);
}

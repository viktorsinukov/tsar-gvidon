/**
 * Чистые правила Telegram-бота для владельцев (ТЗ 4.4): разбор команд и кнопок, периоды «занято».
 * Сетевые вызовы и база — на сервере.
 */
import { MSK_OFFSET_MIN } from "../booking/quote";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export type BotCommand = { kind: "start"; code: string | null } | { kind: "busy" } | { kind: "stop" } | { kind: "help" };

export function parseCommand(text: string): BotCommand {
  const t = text.trim();
  const start = /^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{8,64}))?$/.exec(t);
  if (start) return { kind: "start", code: start[1] ?? null };
  if (/^\/busy(?:@\w+)?$/.test(t) || /^занято$/i.test(t)) return { kind: "busy" };
  if (/^\/stop(?:@\w+)?$/.test(t)) return { kind: "stop" };
  return { kind: "help" };
}

/** Данные кнопок (до 64 байт): c/r — подтвердить/отклонить заказ, b — выбрать баню, d — закрыть на N дней. */
export type BotAction =
  | { kind: "confirm"; orderId: string }
  | { kind: "reject"; orderId: string }
  | { kind: "bath"; bathId: string }
  | { kind: "busy"; bathId: string; days: 1 | 2 | 3 };

export function parseCallback(data: string): BotAction | null {
  let m = new RegExp(`^([crb]):(${UUID})$`).exec(data);
  if (m) {
    const id = m[2]!;
    return m[1] === "c" ? { kind: "confirm", orderId: id } : m[1] === "r" ? { kind: "reject", orderId: id } : { kind: "bath", bathId: id };
  }
  m = new RegExp(`^d:(${UUID}):([123])$`).exec(data);
  if (m) return { kind: "busy", bathId: m[1]!, days: Number(m[2]) as 1 | 2 | 3 };
  return null;
}

export const BUSY_OPTIONS: { days: 1 | 2 | 3; label: string }[] = [
  { days: 1, label: "Сегодня" },
  { days: 2, label: "Сегодня и завтра" },
  { days: 3, label: "3 дня" },
];

/** Период «занято»: с полуночи сегодняшнего дня по Москве на N суток. */
export function busyRange(now: Date, days: number): { startsAt: Date; endsAt: Date } {
  const off = MSK_OFFSET_MIN * 60_000;
  const local = now.getTime() + off;
  const startsAt = new Date(local - (local % 86_400_000) - off);
  return { startsAt, endsAt: new Date(startsAt.getTime() + days * 86_400_000) };
}

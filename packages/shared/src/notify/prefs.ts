/**
 * Настройки уведомлений: какие события и по каким каналам получать.
 * Храним только отключённые сочетания «событие:канал» — по умолчанию включено всё.
 * Обязательные (коды входа и подписи актов, срывы, штрафы, блокировки) не отключаются.
 */
export const NOTIFY_EVENTS = {
  new_order: { title: "Новые заявки на мои бани", hint: "Ответить нужно за 10 минут", channels: ["sms", "telegram", "push"] },
  order_status: { title: "Подтверждение и отказ по моим заказам", hint: "", channels: ["sms", "push"] },
  chat: { title: "Сообщения в чате заказа", hint: "", channels: ["push"] },
  trips: { title: "Водители: взятые рейсы и встречные цены", hint: "", channels: ["sms", "push"] },
  bather: { title: "Банщики: заявки, предложения и выбор мастера", hint: "", channels: ["push"] },
} as const;

export type NotifyEvent = keyof typeof NOTIFY_EVENTS;
export type NotifyChannel = "sms" | "telegram" | "push";

export const NOTIFY_CHANNELS: Record<NotifyChannel, string> = { sms: "SMS", telegram: "Telegram", push: "Браузер" };

export const notifyKey = (event: NotifyEvent, channel: NotifyChannel) => `${event}:${channel}`;

/** Только известные сочетания, без повторов. */
export function sanitizeNotifyOff(input: readonly string[]): string[] {
  const valid = new Set(Object.entries(NOTIFY_EVENTS).flatMap(([e, v]) => v.channels.map((c) => `${e}:${c}`)));
  return [...new Set(input.filter((k) => valid.has(k)))].sort();
}

export function notifyEnabled(off: readonly string[], event: NotifyEvent, channel: NotifyChannel): boolean {
  return !off.includes(notifyKey(event, channel));
}

/** Новые заявки выключены во всех каналах — владелец рискует не успеть за 10 минут. */
export function missesNewOrders(off: readonly string[]): boolean {
  return NOTIFY_EVENTS.new_order.channels.every((c) => off.includes(notifyKey("new_order", c)));
}

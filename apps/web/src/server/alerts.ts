import "server-only";
import { env } from "./env";

/**
 * Оповещения команды о сбоях — в служебный чат Telegram (OPS_ALERT_CHAT_ID) и в журнал.
 * Один и тот же вид сбоя — не чаще раза в 10 минут с одного экземпляра сайта, чтобы не завалить чат.
 * В текст не попадают персональные данные: только вид сбоя, код ошибки и номер заказа/платежа.
 */
export type AlertKind = "payment_start" | "payment_webhook" | "payment_capture" | "refund" | "reconcile" | "cron" | "sms" | "deploy";

const last = new Map<AlertKind, number>();
const WINDOW_MS = 10 * 60_000;

const TITLES: Record<AlertKind, string> = {
  payment_start: "ЮKassa не создала платёж",
  payment_webhook: "Не обработано уведомление ЮKassa",
  payment_capture: "Не получилось списать или разморозить оплату",
  refund: "Не прошёл возврат на карту",
  reconcile: "Сверка с ЮKassa: расхождение",
  cron: "Таймер /api/cron/sweep упал",
  sms: "SMS-шлюз не отправил сообщение",
  deploy: "Выкладка",
};

/** Текст ошибки без строк подключения, токенов и телефонов. */
export function scrub(text: string): string {
  return text
    .replace(/postgres(?:ql)?:\/\/\S+/g, "postgres://***")
    .replace(/(Bearer|Basic)\s+\S+/gi, "$1 ***")
    .replace(/\bbot\d+:[\w-]+/g, "bot***")
    .replace(/\+?7\d{10}\b/g, "+7•••")
    .slice(0, 500);
}

export async function alert(kind: AlertKind, detail: string, ref?: string): Promise<void> {
  const now = Date.now();
  const msg = `⚠️ ${TITLES[kind]}${ref ? ` · ${ref}` : ""}\n${scrub(detail)}`;
  console.error(JSON.stringify({ level: "error", kind: `alert.${kind}`, ref, detail: scrub(detail) }));
  if ((last.get(kind) ?? 0) > now - WINDOW_MS) return;
  last.set(kind, now);
  const chat = env().OPS_ALERT_CHAT_ID;
  if (!chat) return;
  const { sendOps } = await import("./telegram");
  await sendOps(chat, msg).catch(() => undefined);
}

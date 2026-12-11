import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { autoAcceptPickups } from "@/server/acts";
import { remindOsago } from "@/server/drivers";
import { purgeExpired } from "@/server/account";
import { syncDue } from "@/server/ical";
import { chargeSubscriptions } from "@/server/ledger";
import { sweepExpired } from "@/server/orders";
import { sweepCertificates } from "@/server/certificates";
import { reconcilePayments, sweepUnpaid } from "@/server/pay/flow";
import { alert } from "@/server/alerts";
import { forwardSupportReplies } from "@/server/telegram";
import { crmStaffReminders } from "@/server/crmReminders";
import { remindRepeatOrders } from "@/server/marketing";

export const runtime = "nodejs";

/**
 * Обработка истёкших заявок по расписанию (триггер Яндекс Облака раз в минуту).
 * Доступ — по секрету CRON_SECRET в заголовке Authorization: Bearer <секрет>.
 * Без секрета эндпоинт выключен.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  if (secret.length < 32 || a.length !== b.length || !timingSafeEqual(a, b)) {
    return new NextResponse("Not found", { status: 404 });
  }
  // Каждая задача — отдельно: сбой одной не останавливает остальные, команда получает оповещение
  const step = async <T,>(name: string, fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch (e) {
      await alert("cron", `${name}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  };
  const unpaid = await step("неоплаченные брони", sweepUnpaid);
  const supportTg = await step("ответы поддержки в Telegram", forwardSupportReplies);
  const reminders = await step("напоминания сотрудникам", crmStaffReminders);
  const processed = await step("истёкшие заявки", sweepExpired);
  const accepted = await step("автоприёмка актов", autoAcceptPickups);
  const charged = await step("абонентская плата", chargeSubscriptions);
  const osago = await step("напоминания ОСАГО", remindOsago);
  // Сроки хранения — раз в 15 минут достаточно.
  const purged = new Date().getUTCMinutes() % 15 === 0 || new URL(req.url).searchParams.get("purge") === "1" ? await step("сроки хранения", purgeExpired) : null;
  const calendars = await step("календари", syncDue);
  // Сверка с ЮKassa — раз в сутки, в 03:07 МСК (00:07 UTC), или по ?reconcile=1
  const now = new Date();
  const reconciled = (now.getUTCHours() === 0 && now.getUTCMinutes() === 7) || new URL(req.url).searchParams.get("reconcile") === "1" ? await step("сверка с ЮKassa", () => reconcilePayments()) : null;
  const certificates = await step("сертификаты", sweepCertificates);
  // Напоминания о повторном заказе (реклама, только с согласием) — днём, с 11:00 до 12:00 МСК, или по ?repeat=1
  const repeat = (now.getUTCHours() === 8 && now.getUTCMinutes() % 10 === 0) || new URL(req.url).searchParams.get("repeat") === "1" ? await step("напоминания о повторном заказе", () => remindRepeatOrders(now)) : null;
  return NextResponse.json({ ok: true, unpaid, supportTg, reminders, processed, accepted, charged, osago, purged, calendars, certificates, reconciled, repeat }, { headers: { "Cache-Control": "no-store" } });
}

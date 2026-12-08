import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { autoAcceptPickups } from "@/server/acts";
import { remindOsago } from "@/server/drivers";
import { purgeExpired } from "@/server/account";
import { syncDue } from "@/server/ical";
import { chargeSubscriptions } from "@/server/ledger";
import { sweepExpired } from "@/server/orders";
import { sweepCertificates } from "@/server/certificates";
import { sweepUnpaid } from "@/server/pay/flow";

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
  const unpaid = await sweepUnpaid();
  const processed = await sweepExpired();
  const accepted = await autoAcceptPickups();
  const charged = await chargeSubscriptions();
  const osago = await remindOsago();
  // Сроки хранения — раз в 15 минут достаточно.
  const purged = new Date().getUTCMinutes() % 15 === 0 || new URL(req.url).searchParams.get("purge") === "1" ? await purgeExpired() : null;
  const calendars = await syncDue();
  const certificates = await sweepCertificates();
  return NextResponse.json({ ok: true, unpaid, processed, accepted, charged, osago, purged, calendars, certificates }, { headers: { "Cache-Control": "no-store" } });
}

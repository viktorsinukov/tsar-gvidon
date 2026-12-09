import { NextResponse } from "next/server";
import { isYooKassaIp, parseYkNotification } from "@gvidon/shared";
import { clientIp } from "@/server/crypto";
import { alert } from "@/server/alerts";
import { env } from "@/server/env";
import { syncProviderPayment } from "@/server/pay/flow";

export const runtime = "nodejs";

/**
 * Уведомления ЮKassa (payment.waiting_for_capture, payment.succeeded, payment.canceled, refund.succeeded).
 * У уведомлений нет подписи, поэтому: 1) принимаем только с адресов ЮKassa; 2) из тела берём лишь id платежа,
 * а статус запрашиваем у ЮKassa сами. Ответ 200 — иначе ЮKassa будет повторять уведомление сутки.
 */
export async function POST(req: Request) {
  if (env().PAYMENT_PROVIDER !== "yookassa") return new NextResponse("Not found", { status: 404 });
  const ip = clientIp(req.headers);
  if (env().TRUST_PROXY === "1" && !isYooKassaIp(ip)) return new NextResponse("Forbidden", { status: 403 });
  const body = await req.json().catch(() => null);
  const n = parseYkNotification(body);
  if (!n) return NextResponse.json({ ok: true, ignored: true });
  try {
    await syncProviderPayment(n.paymentId);
  } catch (e) {
    await alert("payment_webhook", e instanceof Error ? e.message : String(e), `платёж ${n.paymentId.slice(0, 8)}`);
    return new NextResponse("Retry", { status: 500 }); // ЮKassa повторит позже
  }
  return NextResponse.json({ ok: true });
}

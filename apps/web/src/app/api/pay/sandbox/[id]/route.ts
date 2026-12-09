import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { ykAmount } from "@gvidon/shared";
import { env } from "@/server/env";
import { noStore, parseJson } from "@/server/http";
import { applyProviderState, returnPathFor } from "@/server/pay/flow";
import { currentSession } from "@/server/session";

export const runtime = "nodejs";

const Body = z.object({ action: z.enum(["pay", "decline"]) }).strict();

/**
 * Песочница оплаты (PAYMENT_PROVIDER=sandbox): «Оплатить» замораживает деньги, «Отказаться» — оплата не прошла.
 * Повторяет уведомления ЮKassa. Только владелец платежа, только в песочнице.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (env().PAYMENT_PROVIDER !== "sandbox" && env().E2E !== "1") return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const { id } = await ctx.params;
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const row = await prisma.payment.findUnique({ where: { providerPaymentId: id } });
  if (!row || row.clientId !== session.userId || row.provider !== "sandbox") return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  if (row.status !== "pending") return NextResponse.json({ error: "wrong_status" }, { status: 409, headers: noStore });
  const pay = parsed.data.action === "pay";
  // Бронь — деньги замораживаются до решения владельца; сертификат и банщик — списываются сразу
  const okStatus = row.purpose === "booking" ? "waiting_for_capture" : "succeeded";
  await applyProviderState(row, { id, status: pay ? okStatus : "canceled", paid: pay, amount: ykAmount(row.amount + row.deposit), ...(pay ? {} : { cancellation_details: { party: "payment_network", reason: "card_declined" } }) });
  return NextResponse.json({ ok: true, next: await returnPathFor(row.id) }, { headers: noStore });
}

import "server-only";
import { prisma } from "@gvidon/db";
import { alert } from "./alerts";
import { refundToCertificate } from "./certificates";
import { refundToCard } from "./pay/flow";

/**
 * Возврат денег клиенту при отмене или срыве заказа.
 * Порядок: сначала на сертификат (сколько с него списали), затем бонусы, остальное — на карту.
 * Повторный вызов по тому же заказу ничего не делает.
 *
 * ЮKassa: пока деньги только заморожены (владелец ещё не ответил), на карту ничего не возвращается —
 * эту часть просто не спишут при расчёте группы. После списания возврат уходит в ЮKassa вместе с залогом заказа.
 * Режим test — только запись.
 */
export async function refundOrder(orderId: string, amount: number): Promise<{ toCert: number; toBonus: number; toCard: number } | null> {
  if (amount <= 0) return null;
  const res = await prisma.$transaction(async (tx) => {
    const o = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, number: true, clientId: true, groupId: true, paymentId: true, deposit: true, depositState: true } });
    if (!o?.paymentId || !o.groupId) return null;
    const key = `refund:${o.id}`;
    if ((await tx.bonusTx.findUnique({ where: { idempotencyKey: key } })) || (await tx.orderEvent.findFirst({ where: { orderId: o.id, type: "refunded" }, select: { id: true } }))) return null;
    const pay = await tx.payment.findUnique({ where: { id: o.paymentId } });
    if (!pay) return null;
    let left = amount;
    const toCert = Math.min(left, await refundToCertificate(tx, o.groupId, Math.min(left, pay.certUsed)));
    left -= toCert;
    // Бонусы одного платежа возвращаются не больше, чем ими заплатили, — с учётом уже вернувшегося по другим заказам группы
    const sameTicket = await tx.order.findMany({ where: { paymentId: pay.id }, select: { id: true } });
    const bonusBack = await tx.bonusTx.aggregate({ where: { kind: "refund", orderId: { in: sameTicket.map((x) => x.id) } }, _sum: { amount: true } });
    const toBonus = Math.max(0, Math.min(left, pay.bonusUsed - (bonusBack._sum.amount ?? 0)));
    left -= toBonus;
    if (toBonus > 0) await tx.bonusTx.create({ data: { userId: o.clientId, amount: toBonus, kind: "refund", orderId: o.id, idempotencyKey: key } });
    const captured = pay.status === "paid" || pay.status === "partially_refunded";
    const onHold = pay.status === "pending" || pay.status === "authorized" || pay.status === "canceled";
    const toCard = onHold ? 0 : Math.min(left, pay.amount - pay.refunded);
    // Залог по отменённому заказу после списания возвращается вместе с суммой (ЮKassa); в режиме test он не списывался
    const deposit = captured && pay.provider !== "test" && o.depositState === "held" ? o.deposit : 0;
    // Отметка о возврате в истории заказа — защищает от повторного возврата (бонусная проводка с нулём запрещена)
    await tx.orderEvent.create({ data: { orderId: o.id, type: "refunded", data: { toCert, toBonus, toCard, deposit } } });
    if (deposit > 0) await tx.order.update({ where: { id: o.id }, data: { depositState: "returned", depositReturned: deposit } });
    if (!onHold) {
      const refunded = pay.refunded + toCard + deposit;
      const base = pay.provider === "test" ? pay.amount : Math.max(pay.captured, pay.amount);
      await tx.payment.update({ where: { id: pay.id }, data: { refunded, status: refunded >= base ? "refunded" : "partially_refunded" } });
    }
    return { toCert, toBonus, toCard, deposit, paymentId: pay.id, number: o.number };
  });
  if (!res) return null;
  if (res.toCard + res.deposit > 0) {
    await refundToCard(res.paymentId, res.toCard + res.deposit, `refund:${orderId}`, `Возврат по заказу №${res.number}`).catch((e: unknown) => alert("refund", e instanceof Error ? e.message : String(e), `заказ ${orderId.slice(0, 8)}`));
  }
  return { toCert: res.toCert, toBonus: res.toBonus, toCard: res.toCard };
}

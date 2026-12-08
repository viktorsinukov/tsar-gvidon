import "server-only";
import { prisma } from "@gvidon/db";
import { refundToCertificate } from "./certificates";

/**
 * Возврат денег клиенту при отмене или срыве заказа, оплаченного онлайн (тестовый режим — запись без реального возврата).
 * Порядок: сначала на сертификат (сколько с него списали), затем бонусы, остальное — на карту.
 * Повторный вызов по тому же заказу ничего не делает.
 */
export async function refundOrder(orderId: string, amount: number): Promise<{ toCert: number; toBonus: number; toCard: number } | null> {
  if (amount <= 0) return null;
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, clientId: true, groupId: true, paymentId: true } });
    if (!o?.paymentId || !o.groupId) return null;
    const key = `refund:${o.id}`;
    if ((await tx.bonusTx.findUnique({ where: { idempotencyKey: key } })) || (await tx.orderEvent.findFirst({ where: { orderId: o.id, type: "refunded" }, select: { id: true } }))) return null;
    const pay = await tx.payment.findUnique({ where: { id: o.paymentId } });
    if (!pay) return null;
    let left = amount;
    const toCert = Math.min(left, await refundToCertificate(tx, o.groupId, Math.min(left, pay.certUsed)));
    left -= toCert;
    const toBonus = Math.min(left, pay.bonusUsed);
    left -= toBonus;
    if (toBonus > 0) await tx.bonusTx.create({ data: { userId: o.clientId, amount: toBonus, kind: "refund", orderId: o.id, idempotencyKey: key } });
    const toCard = Math.min(left, pay.amount - pay.refunded);
    // Отметка о возврате в истории заказа — защищает от повторного возврата (бонусная проводка с нулём запрещена)
    await tx.orderEvent.create({ data: { orderId: o.id, type: "refunded", data: { toCert, toBonus, toCard } } });
    const refunded = pay.refunded + toCard;
    await tx.payment.update({ where: { id: pay.id }, data: { refunded, status: refunded >= pay.amount ? "refunded" : "partially_refunded" } });
    return { toCert, toBonus, toCard };
  });
}

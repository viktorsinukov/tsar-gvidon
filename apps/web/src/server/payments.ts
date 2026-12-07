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
    if (await tx.bonusTx.findUnique({ where: { idempotencyKey: key } })) return null;
    const pay = await tx.payment.findUnique({ where: { id: o.paymentId } });
    if (!pay) return null;
    let left = amount;
    const toCert = Math.min(left, await refundToCertificate(tx, o.groupId, Math.min(left, pay.certUsed)));
    left -= toCert;
    const toBonus = Math.min(left, pay.bonusUsed);
    left -= toBonus;
    // Отметка о возврате (сумма 0, если бонусы не списывались) — защищает от повторного возврата
    await tx.bonusTx.create({ data: { userId: o.clientId, amount: toBonus, kind: "refund", orderId: o.id, idempotencyKey: key } });
    const toCard = Math.min(left, pay.amount - pay.refunded);
    const refunded = pay.refunded + toCard;
    await tx.payment.update({ where: { id: pay.id }, data: { refunded, status: refunded >= pay.amount ? "refunded" : "partially_refunded" } });
    return { toCert, toBonus, toCard };
  });
}

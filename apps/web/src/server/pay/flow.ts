import "server-only";
import { depositReturnKop, groupCaptureKop, groupResolved, reconcileMismatch, ykKop, ykReceipt, type YkPayment } from "@gvidon/shared";
import { prisma } from "@gvidon/db";
import { alert } from "../alerts";
import { env } from "../env";
import { paymentProvider, providerFor, type PaymentProvider } from "./provider";

/**
 * Путь денег брони при платёжном сервисе (ЮKassa или песочница):
 *   оформление → платёж «pending», заказы «ждут оплаты» (владелец их не видит) →
 *   деньги заморожены (waiting_for_capture) → заявки уходят владельцам, 10 минут на ответ →
 *   все заявки решены → списываем по подтверждённым, по остальным снимаем заморозку →
 *   отмена после списания — возврат на карту; сдача бани — возврат залога.
 * В режиме test деньги не двигаются, оплата считается прошедшей сразу.
 */

/** Сколько минут у клиента на страницу оплаты, пока даты держатся за ним. */
export const PAY_WINDOW_MIN = 15;
const CONFIRM_MS = 10 * 60_000;

type Row = NonNullable<Awaited<ReturnType<typeof prisma.payment.findUnique>>>;

/** После оформления: создать платёж у провайдера и вернуть ссылку на страницу оплаты. */
export async function startPayment(paymentId: string, groupId: string, p: PaymentProvider = paymentProvider()): Promise<string | null> {
  const row = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
  if (!p.async) return null;
  const hold = row.amount + row.deposit;
  if (hold === 0) {
    // Всё оплачено сертификатом и бонусами, залога нет — замораживать нечего
    await prisma.payment.update({ where: { id: row.id }, data: { status: "paid" } });
    await activateGroup(groupId);
    return null;
  }
  const orders = await prisma.order.findMany({ where: { groupId }, select: { number: true, orderTotal: true, deposit: true, bath: { select: { title: true } } }, orderBy: { number: "asc" } });
  const client = await prisma.user.findUniqueOrThrow({ where: { id: row.clientId }, select: { phone: true } });
  const items = orders.flatMap((o) => [
    { title: `Аренда бани «${o.bath.title}», заказ №${o.number}`, kop: o.orderTotal, qty: 1 },
    { title: `Залог за баню, заказ №${o.number} (возвращается)`, kop: o.deposit, qty: 1 },
  ]);
  // Бонусы и сертификат уменьшают первую позицию: в чеке только то, что платится картой
  let off = row.bonusUsed + row.certUsed;
  for (const it of items) {
    const d = Math.min(off, it.kop);
    it.kop -= d;
    off -= d;
  }
  const origin = (env().APP_ORIGIN ?? "http://localhost:3000").replace(/\/$/, "");
  const yk = await p.create(
    {
      kop: hold,
      capture: false,
      description: `Царь Гвидон: заказ №${orders.map((o) => o.number).join(", №")}`,
      returnUrl: `${origin}/checkout/done?g=${groupId}`,
      metadata: { payment: row.id, group: groupId },
      receipt: ykReceipt(client.phone, items, hold),
    },
    `create:${row.id}`,
  );
  const url = yk.confirmation?.confirmation_url ?? null;
  await prisma.payment.update({
    where: { id: row.id },
    data: { provider: p.name, providerPaymentId: yk.id, confirmationUrl: url, expiresAt: new Date(Date.now() + PAY_WINDOW_MIN * 60_000) },
  });
  return url;
}

/**
 * Разовая оплата без ожидания владельца — сертификат, банщик: сразу списание (capture: true).
 * Возвращает ссылку на страницу оплаты; итог приходит уведомлением.
 */
export async function startSimplePayment(paymentId: string, opts: { description: string; returnPath: string; items: { title: string; kop: number; qty: number }[] }, p: PaymentProvider = paymentProvider()): Promise<string | null> {
  if (!p.async) return null;
  const row = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
  const client = await prisma.user.findUniqueOrThrow({ where: { id: row.clientId }, select: { phone: true } });
  const origin = (env().APP_ORIGIN ?? "http://localhost:3000").replace(/\/$/, "");
  const yk = await p.create(
    { kop: row.amount, capture: true, description: opts.description, returnUrl: `${origin}${opts.returnPath}`, metadata: { payment: row.id, purpose: row.purpose }, receipt: ykReceipt(client.phone, opts.items, row.amount) },
    `create:${row.id}`,
  );
  const url = yk.confirmation?.confirmation_url ?? null;
  await prisma.payment.update({ where: { id: row.id }, data: { provider: p.name, providerPaymentId: yk.id, confirmationUrl: url, expiresAt: new Date(Date.now() + PAY_WINDOW_MIN * 60_000) } });
  return url;
}

/** Куда вернуть покупателя после страницы оплаты (песочница и ЮKassa). */
export async function returnPathFor(paymentId: string): Promise<string> {
  const row = await prisma.payment.findUnique({ where: { id: paymentId }, select: { purpose: true } });
  if (row?.purpose === "certificate") return "/account/certificates";
  if (row?.purpose === "bather") {
    const off = await prisma.batherOffer.findFirst({ where: { paymentId }, select: { request: { select: { orderId: true } } } });
    return off ? `/account/orders/${off.request.orderId}` : "/account/orders";
  }
  const g = await prisma.order.findFirst({ where: { paymentId }, select: { groupId: true } });
  return `/checkout/done?g=${g?.groupId ?? ""}`;
}

/** Успех или провал разовой оплаты — передать разделу, которому она принадлежит. */
async function simpleOutcome(row: Row, ok: boolean) {
  if (row.purpose === "certificate") {
    const { certificatePaid, certificateUnpaid } = await import("../certificates");
    await (ok ? certificatePaid(row.id) : certificateUnpaid(row.id));
  } else if (row.purpose === "bather") {
    const { batherPaid, batherUnpaid } = await import("../bathers");
    await (ok ? batherPaid(row.id) : batherUnpaid(row.id));
  }
}

/** Заказы группы оплачены (деньги заморожены) → заявки уходят владельцам, отсчёт 10 минут. */
async function activateGroup(groupId: string) {
  const now = Date.now();
  const orders = await prisma.order.findMany({ where: { groupId, status: "awaiting_payment" }, select: { id: true, number: true, clientId: true, bath: { select: { ownerId: true, title: true } } } });
  for (const o of orders) {
    const moved = await prisma.order.updateMany({ where: { id: o.id, status: "awaiting_payment" }, data: { status: "awaiting_confirmation", confirmBy: new Date(now + CONFIRM_MS), version: { increment: 1 } } });
    if (moved.count === 0) continue;
    await prisma.orderEvent.create({ data: { orderId: o.id, type: "paid", fromStatus: "awaiting_payment", toStatus: "awaiting_confirmation" } });
    const thread = await prisma.chatThread.findFirst({ where: { orderId: o.id }, select: { id: true } });
    if (thread) {
      await prisma.chatMember.createMany({ data: [{ threadId: thread.id, userId: o.bath.ownerId, role: "owner" }], skipDuplicates: true });
      await prisma.chatMessage.create({ data: { threadId: thread.id, text: `Оплата прошла, деньги заморожены. Владелец подтвердит заявку №${o.number} в течение 10 минут.` } });
    }
    const { notifyNewOrderById } = await import("../orders");
    await notifyNewOrderById(o.id).catch((e: unknown) => console.error("notify new order", e));
  }
}

/** Оплата не прошла или время вышло: заказы отменяются, даты освобождаются, бонусы и сертификат возвращаются. */
async function failGroup(groupId: string, reason: string) {
  const orders = await prisma.order.findMany({ where: { groupId, status: "awaiting_payment" }, select: { id: true, orderTotal: true } });
  const { refundOrder } = await import("../payments");
  for (const o of orders) {
    const moved = await prisma.order.updateMany({ where: { id: o.id, status: "awaiting_payment" }, data: { status: "cancelled", cancelReason: reason, version: { increment: 1 } } });
    if (moved.count === 0) continue;
    await prisma.$transaction([
      prisma.calendarBlock.deleteMany({ where: { orderId: o.id } }),
      prisma.orderEvent.create({ data: { orderId: o.id, type: "payment_failed", fromStatus: "awaiting_payment", toStatus: "cancelled", data: { reason } } }),
    ]);
    await refundOrder(o.id, o.orderTotal);
  }
}

/**
 * Применить состояние платежа у провайдера к нашей записи. Вызывается из уведомления ЮKassa,
 * со страницы «Заказ оформлен» (если уведомление задержалось) и из песочницы. Повторный вызов безопасен.
 */
export async function applyProviderState(row: Row, yk: YkPayment) {
  if (row.purpose !== "booking") {
    if ((yk.status === "succeeded" || yk.status === "waiting_for_capture") && row.status === "pending") {
      const upd = await prisma.payment.updateMany({ where: { id: row.id, status: "pending" }, data: { status: "paid", captured: ykKop(yk.amount.value) } });
      if (upd.count) await simpleOutcome(row, true);
    } else if (yk.status === "canceled" && row.status === "pending") {
      const upd = await prisma.payment.updateMany({ where: { id: row.id, status: "pending" }, data: { status: "canceled" } });
      if (upd.count) await simpleOutcome(row, false);
    }
    return;
  }
  const groupId = await groupOf(row.id);
  if (yk.status === "waiting_for_capture" && row.status === "pending") {
    const upd = await prisma.payment.updateMany({ where: { id: row.id, status: "pending" }, data: { status: "authorized" } });
    if (upd.count && groupId) {
      await activateGroup(groupId);
      await settleGroupPayment(groupId);
    }
  } else if (yk.status === "canceled" && (row.status === "pending" || row.status === "authorized")) {
    const upd = await prisma.payment.updateMany({ where: { id: row.id, status: { in: ["pending", "authorized"] } }, data: { status: "canceled" } });
    if (upd.count && groupId) await failGroup(groupId, yk.cancellation_details?.reason === "expired_on_capture" ? "hold_expired" : "payment_failed");
  } else if (yk.status === "succeeded" && row.status !== "paid" && row.status !== "refunded" && row.status !== "partially_refunded") {
    await prisma.payment.updateMany({ where: { id: row.id, status: { in: ["pending", "authorized"] } }, data: { status: "paid", captured: ykKop(yk.amount.value) } });
  }
}

async function groupOf(paymentId: string): Promise<string | null> {
  return (await prisma.order.findFirst({ where: { paymentId }, select: { groupId: true } }))?.groupId ?? null;
}

/** Синхронизация по id платежа у провайдера (уведомление, возврат клиента со страницы оплаты). */
export async function syncProviderPayment(providerPaymentId: string) {
  const row = await prisma.payment.findUnique({ where: { providerPaymentId } });
  if (!row) return null;
  const yk = await providerFor(row.provider).get(providerPaymentId);
  await applyProviderState(row, yk);
  return prisma.payment.findUnique({ where: { id: row.id } });
}

/**
 * Все заявки группы решены → списываем по подтверждённым, остальное размораживаем.
 * Вызывается после каждого ответа владельца, отмены клиентом и срыва по таймеру.
 */
export async function settleGroupPayment(groupId: string | null) {
  if (!groupId) return;
  const orders = await prisma.order.findMany({ where: { groupId }, select: { id: true, status: true, orderTotal: true, deposit: true, paymentId: true } });
  const paymentId = orders.find((o) => o.paymentId)?.paymentId;
  if (!paymentId || !groupResolved(orders)) return;
  const row = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!row || row.status !== "authorized" || !row.providerPaymentId) return;
  const p = providerFor(row.provider);
  const events = await prisma.orderEvent.findMany({ where: { orderId: { in: orders.map((o) => o.id) }, type: "refunded" }, select: { data: true } });
  const returned = events.reduce((s, e) => {
    const d = e.data as { toCert?: number; toBonus?: number } | null;
    return s + (d?.toCert ?? 0) + (d?.toBonus ?? 0);
  }, 0);
  const kop = groupCaptureKop(row.amount + row.deposit, orders, row.bonusUsed + row.certUsed, returned);
  if (kop === 0) {
    await p.cancel(row.providerPaymentId, `cancel:${row.id}`);
    await prisma.payment.updateMany({ where: { id: row.id, status: "authorized" }, data: { status: "canceled" } });
    return;
  }
  const yk = await p.capture(row.providerPaymentId, kop, `capture:${row.id}`);
  await prisma.payment.updateMany({ where: { id: row.id, status: "authorized" }, data: { status: "paid", captured: ykKop(yk.amount.value) } });
}

/** Возврат на карту после списания (отмена, срыв, залог). В режиме test — только запись. */
export async function refundToCard(paymentId: string, kop: number, key: string, why: string) {
  if (kop <= 0) return;
  const row = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!row?.providerPaymentId || (row.status !== "paid" && row.status !== "partially_refunded" && row.status !== "refunded")) return;
  await providerFor(row.provider).refund(row.providerPaymentId, kop, key, why);
}

/**
 * Возврат залога после завершения заказа: залог минус удержание за уборку.
 * Если по акту забора открыт спор (повреждения) — залог ждёт решения поддержки.
 */
export async function returnDeposit(orderId: string, retained: number, disputed: boolean) {
  const o = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true, number: true, deposit: true, depositState: true, paymentId: true } });
  if (!o || o.depositState !== "held" || o.deposit === 0) return null;
  if (disputed) {
    await prisma.order.updateMany({ where: { id: o.id, depositState: "held" }, data: { depositState: "disputed" } });
    return null;
  }
  const back = depositReturnKop(o.deposit, retained);
  const upd = await prisma.order.updateMany({ where: { id: o.id, depositState: "held" }, data: { depositState: "returned", depositReturned: back } });
  if (upd.count === 0) return null;
  await prisma.orderEvent.create({ data: { orderId: o.id, type: "deposit_returned", data: { back, retained: o.deposit - back } } });
  if (o.paymentId && back > 0) {
    await refundToCard(o.paymentId, back, `deposit:${o.id}`, `Возврат залога, заказ №${o.number}`).catch((e: unknown) => console.error("deposit refund", e));
    const row = await prisma.payment.findUnique({ where: { id: o.paymentId }, select: { refunded: true, captured: true, provider: true } });
    if (row && row.provider !== "test") {
      const refunded = row.refunded + back;
      await prisma.payment.update({ where: { id: o.paymentId }, data: { refunded, status: refunded >= row.captured ? "refunded" : "partially_refunded" } });
    }
  }
  return back;
}

/** Не оплатили за 15 минут: снять заморозку у провайдера (если она была) и отменить заказы. */
export async function sweepUnpaid(): Promise<number> {
  const stale = await prisma.payment.findMany({ where: { status: "pending", expiresAt: { lt: new Date() } }, take: 100 });
  let n = 0;
  for (const row of stale) {
    let yk: YkPayment | null = null;
    if (row.providerPaymentId) yk = await providerFor(row.provider).get(row.providerPaymentId).catch(() => null);
    if (yk && yk.status !== "pending") {
      await applyProviderState(row, yk); // оплатил в последний момент — уведомление ещё не дошло
      continue;
    }
    if (yk && row.providerPaymentId) await providerFor(row.provider).cancel(row.providerPaymentId, `cancel:${row.id}`).catch(() => undefined);
    const upd = await prisma.payment.updateMany({ where: { id: row.id, status: "pending" }, data: { status: "canceled" } });
    if (upd.count && row.purpose !== "booking") {
      await simpleOutcome(row, false);
      n++;
      continue;
    }
    const g = await groupOf(row.id);
    if (upd.count && g) {
      await failGroup(g, "payment_timeout");
      n++;
    }
  }
  return n;
}

/** Клиент вернулся со страницы ЮKassa раньше уведомления: свериться по его неоплаченным платежам за последние полчаса. */
export async function syncPendingFor(clientId: string) {
  const rows = await prisma.payment.findMany({ where: { clientId, status: "pending", provider: "yookassa", createdAt: { gt: new Date(Date.now() - 30 * 60_000) } }, select: { providerPaymentId: true }, take: 5 });
  for (const r of rows) if (r.providerPaymentId) await syncProviderPayment(r.providerPaymentId).catch((e: unknown) => console.error("payment sync", e));
}

/**
 * Ежедневная сверка с платёжным сервисом (ТЗ 13, «Безопасность платежей»): платежи за последние 3 суток
 * сравниваются с состоянием у провайдера. Безопасные переходы применяются (как из уведомления),
 * о каждом расхождении — оповещение команде. Режим test не сверяется: там деньги не двигаются.
 */
export async function reconcilePayments(days = 3): Promise<{ checked: number; mismatches: number }> {
  const rows = await prisma.payment.findMany({
    where: { provider: { not: "test" }, providerPaymentId: { not: null }, updatedAt: { gt: new Date(Date.now() - days * 86_400_000) } },
    orderBy: { updatedAt: "asc" },
    take: 500,
  });
  let mismatches = 0;
  for (const row of rows) {
    if (!row.providerPaymentId) continue;
    const yk = await providerFor(row.provider).get(row.providerPaymentId);
    const diff = reconcileMismatch({ status: row.status, captured: row.captured }, yk);
    if (!diff) continue;
    mismatches++;
    await applyProviderState(row, yk);
    await alert("reconcile", diff, `платёж ${row.id.slice(0, 8)}`);
  }
  return { checked: rows.length, mismatches };
}

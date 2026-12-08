import "server-only";
import { prisma } from "@gvidon/db";
import {
  billingMonth,
  BOOST,
  breachPenalty,
  cancelShare,
  counterPriceDiff,
  driverSettlement,
  ownerSettlement,
  periodByIndex,
  SERVICES,
  summarizePayout,
  TARIFF_INFO,
  type LedgerDraft,
  type LedgerKind,
} from "@gvidon/shared";

/**
 * Денежный журнал (ТЗ 4.7): каждая проводка — отдельная строка с ключом идемпотентности,
 * повторный вызов ничего не задвоит. Журнал только дополняется (триггер в базе).
 */
export async function writeEntries(recipientId: string, orderId: string | null, drafts: readonly LedgerDraft[]): Promise<number> {
  if (drafts.length === 0) return 0;
  const r = await prisma.ledgerEntry.createMany({
    data: drafts.map((d) => ({ recipientId, orderId, kind: d.kind, amount: BigInt(d.amount), idempotencyKey: d.key })),
    skipDuplicates: true,
  });
  return r.count;
}

/**
 * Начисления по завершённому заказу. Плечо, которое вёз водитель портала, уходит водителю
 * (минус 10 %), встречная цена выше оплаченной удерживается у владельца; остальная доставка — владельцу.
 */
export async function settleCompletedOrder(orderId: string) {
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      rentTotal: true,
      extrasTotal: true,
      deliveryTotal: true,
      trips: { where: { status: { in: ["assigned", "done"] } }, select: { id: true, leg: true, amount: true, price: true, driverId: true } },
      bath: { select: { ownerId: true, owner: { select: { partner: { select: { tariff: true } } } } } },
    },
  });
  if (!o || o.status !== "completed") return;
  const tariff = o.bath.owner.partner?.tariff ?? "start";
  let ownerDelivery = o.deliveryTotal;
  const counter: LedgerDraft[] = [];
  for (const t of o.trips) {
    if (!t.driverId) continue;
    const price = t.price ?? t.amount;
    const key = `trip:${t.id}`;
    await writeEntries(t.driverId, o.id, driverSettlement(key, price));
    ownerDelivery -= Math.min(price, t.amount);
    const diff = counterPriceDiff(key, t.amount, price);
    if (diff) counter.push(diff);
  }
  await writeEntries(o.bath.ownerId, o.id, [...ownerSettlement({ id: o.id, rent: o.rentTotal, extras: o.extrasTotal, delivery: Math.max(0, ownerDelivery), ownerDelivers: true }, tariff), ...counter]);
  await prisma.trip.updateMany({ where: { orderId, status: "assigned" }, data: { status: "done" } });
  // Парение состоялось вместе с арендой — начисление мастеру, анкета здоровья удаляется.
  await import("./bathers").then((m) => m.completeRequestForOrder(orderId));
}

export async function settleCancellation(orderId: string, ownerId: string, retained: number) {
  const d = cancelShare(orderId, retained);
  if (d) await writeEntries(ownerId, orderId, [d]);
}

export async function settleBreach(orderId: string, ownerId: string, orderTotal: number) {
  await writeEntries(ownerId, orderId, [breachPenalty(orderId, orderTotal)]);
}

/** Абонплаты за текущий месяц: тариф «Приоритет» и подключённые услуги. Идемпотентно — можно вызывать по расписанию. */
export async function chargeSubscriptions(now = new Date(), onlyOwnerId?: string): Promise<number> {
  const month = billingMonth(now);
  let n = 0;
  const priority = await prisma.partnerProfile.findMany({ where: { tariff: "priority", status: { not: "blocked" }, ...(onlyOwnerId ? { userId: onlyOwnerId } : {}) }, select: { userId: true } });
  for (const p of priority) {
    n += await writeEntries(p.userId, null, [{ kind: "subscription", amount: TARIFF_INFO.priority.fee, key: `tariff:priority:${p.userId}:${month}` }]);
  }
  const services = await prisma.ownerService.findMany({ where: { active: true, ...(onlyOwnerId ? { ownerId: onlyOwnerId } : {}) }, select: { ownerId: true, code: true } });
  for (const s of services) {
    const price = SERVICES[s.code].price;
    if (price > 0) n += await writeEntries(s.ownerId, null, [{ kind: "subscription", amount: price, key: `service:${s.code}:${s.ownerId}:${month}` }]);
  }
  return n;
}

export async function chargeBoost(ownerId: string, boostId: string) {
  await writeEntries(ownerId, null, [{ kind: "subscription", amount: BOOST.price, key: `boost:${boostId}` }]);
}

export const KIND_LABELS: Record<LedgerKind, string> = {
  rent: "Аренда",
  extras: "Допы",
  delivery_leg: "Доставка",
  steam: "Парение",
  tip: "Чаевые",
  referral: "Рефералы",
  surcharge: "Доплата",
  cancel_share: "Удержание при отмене",
  penalty: "Штраф",
  commission: "Комиссия",
  subscription: "Абонплата и услуги",
  driver_counter_price: "Встречная цена водителя",
};

/** Начисления получателя за период с фильтром по виду (экран «Выплаты», ТЗ 4.7). */
export async function statement(recipientId: string, from: Date, to: Date, kind?: LedgerKind) {
  const entries = await prisma.ledgerEntry.findMany({
    where: { recipientId, createdAt: { gte: from, lt: to }, ...(kind ? { kind } : {}) },
    orderBy: { createdAt: "desc" },
    take: 1000,
    select: { id: true, kind: true, amount: true, createdAt: true, payoutId: true, orderId: true },
  });
  const rows = entries.map((e) => ({ ...e, kind: e.kind as LedgerKind, amount: Number(e.amount) }));
  return { rows, summary: summarizePayout(rows.map((r) => ({ kind: r.kind, amount: r.amount }))) };
}

/**
 * Реестр выплат за закрытый период: для каждого получателя — не вошедшие в выплаты проводки до конца периода.
 * Итог ≤ 0 в выплату не идёт: долг переносится на следующий период.
 */
export async function buildRegistry(periodIndex: number): Promise<{ created: number; skipped: number }> {
  const period = periodByIndex(periodIndex);
  if (period.end > new Date()) throw new Error("period is not closed yet");
  const open = await prisma.ledgerEntry.findMany({ where: { payoutId: null, createdAt: { lt: period.end } }, select: { id: true, recipientId: true, kind: true, amount: true } });
  const byRecipient = new Map<string, typeof open>();
  for (const e of open) byRecipient.set(e.recipientId, [...(byRecipient.get(e.recipientId) ?? []), e]);
  let created = 0;
  let skipped = 0;
  for (const [recipientId, entries] of byRecipient) {
    const s = summarizePayout(entries.map((e) => ({ kind: e.kind as LedgerKind, amount: Number(e.amount) })));
    if (s.total <= 0) {
      skipped++;
      continue;
    }
    const done = await prisma.$transaction(async (tx) => {
      const exists = await tx.payout.findUnique({ where: { recipientId_periodIndex: { recipientId, periodIndex } } });
      if (exists) return false;
      const p = await tx.payout.create({
        data: { recipientId, periodIndex, periodStart: period.start, periodEnd: period.end, accrued: BigInt(s.accrued), withheld: BigInt(s.withheld), total: BigInt(s.total) },
      });
      const linked = await tx.ledgerEntry.updateMany({ where: { id: { in: entries.map((e) => e.id) }, payoutId: null }, data: { payoutId: p.id } });
      if (linked.count !== entries.length) throw new Error("ledger changed during registry build");
      return true;
    });
    if (done) created++;
  }
  return { created, skipped };
}

/** CSV для бухгалтерии. Значения, начинающиеся с = + - @, экранируются (защита от формул в Excel). */
export function toCsv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
}

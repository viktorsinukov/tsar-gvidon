import "server-only";
import { prisma } from "@gvidon/db";
import { periodOf } from "@gvidon/shared";
import { statement } from "./ledger";
import { ratingOf } from "./reviews";

const ACTIVE = ["confirmed", "in_transit", "at_client", "pickup", "returned"] as const;

/** Сводка владельца: заявки, ближайшие заказы, деньги текущего периода, загрузка на 30 дней, рейтинг. */
export async function ownerSummary(ownerId: string, now = new Date()) {
  const baths = await prisma.bath.findMany({ where: { ownerId, status: "published" }, select: { id: true } });
  const ids = baths.map((b) => b.id);
  const horizon = new Date(now.getTime() + 30 * 86_400_000);
  const period = periodOf(now);
  const [awaiting, upcoming, blocks, money, unpaid, ratings] = await Promise.all([
    prisma.order.findMany({ where: { bath: { ownerId }, status: "awaiting_confirmation", confirmBy: { gt: now } }, orderBy: { confirmBy: "asc" }, select: { id: true, number: true, confirmBy: true, deliveryAt: true, orderTotal: true, bath: { select: { title: true } } }, take: 10 }),
    prisma.order.findMany({ where: { bath: { ownerId }, status: { in: [...ACTIVE] } }, orderBy: { deliveryAt: "asc" }, select: { id: true, number: true, status: true, deliveryAt: true, pickupAt: true, bath: { select: { title: true } } }, take: 5 }),
    prisma.calendarBlock.findMany({ where: { bathId: { in: ids }, startsAt: { lt: horizon }, endsAt: { gt: now } }, select: { startsAt: true, endsAt: true } }),
    statement(ownerId, period.start, period.end),
    prisma.ledgerEntry.findMany({ where: { recipientId: ownerId, payoutId: null }, select: { kind: true, amount: true } }),
    ratingOf(ids),
  ]);
  const busyMs = blocks.reduce((a, b) => a + (Math.min(b.endsAt.getTime(), horizon.getTime()) - Math.max(b.startsAt.getTime(), now.getTime())), 0);
  const load = ids.length ? Math.round((busyMs / (ids.length * 30 * 86_400_000)) * 100) : 0;
  const reviews = [...ratings.values()];
  const reviewCount = reviews.reduce((a, r) => a + r.count, 0);
  const avg = reviewCount ? Math.round((reviews.reduce((a, r) => a + r.avg * r.count, 0) / reviewCount) * 10) / 10 : null;
  return {
    awaiting,
    upcoming,
    load,
    period: { start: period.start, end: period.end, total: money.summary.total, accrued: money.summary.accrued },
    unpaidEntries: unpaid.length,
    rating: avg,
    reviewCount,
  };
}

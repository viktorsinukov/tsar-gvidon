import "server-only";
import { prisma } from "@gvidon/db";
import { ownerCommission, periodOf, type OwnerTariff } from "@gvidon/shared";
import { statement } from "./ledger";
import { ratingOf } from "./reviews";

const ACTIVE = ["confirmed", "in_transit", "at_client", "pickup", "returned"] as const;
const DAY = 86_400_000;
const MSK = 3 * 3_600_000;

/** Полночь по Москве для момента t. */
export function mskMidnight(t: Date): Date {
  return new Date(Math.floor((t.getTime() + MSK) / DAY) * DAY - MSK);
}

export type CellKind = "platform" | "outside" | "awaiting" | "free";

/**
 * Сводка владельца (прототип 5.0): новая бронь на ответ, деньги месяца, загрузка, ближайшая выплата,
 * рейтинг, календарь на 14 дней по каждой бане и выезды на сегодня.
 */
export async function ownerSummary(ownerId: string, now = new Date()) {
  const [partner, allBaths] = await Promise.all([
    prisma.partnerProfile.findUnique({ where: { userId: ownerId }, select: { tariff: true } }),
    prisma.bath.findMany({ where: { ownerId, status: { in: ["published", "moderation"] } }, select: { id: true, title: true, status: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const tariff: OwnerTariff = partner?.tariff ?? "start";
  const baths = allBaths.filter((b) => b.status === "published");
  const ids = baths.map((b) => b.id);
  const day0 = mskMidnight(now);
  const calEnd = new Date(day0.getTime() + 14 * DAY);
  const monthStart = new Date(Date.UTC(new Date(now.getTime() + MSK).getUTCFullYear(), new Date(now.getTime() + MSK).getUTCMonth(), 1) - MSK);
  const monthEndUtc = new Date(now.getTime() + MSK);
  const monthEnd = new Date(Date.UTC(monthEndUtc.getUTCFullYear(), monthEndUtc.getUTCMonth() + 1, 1) - MSK);
  const monthDays = Math.round((monthEnd.getTime() - monthStart.getTime()) / DAY);
  const period = periodOf(now);
  const todayEnd = new Date(day0.getTime() + DAY);

  const [awaiting, upcoming, blocks, waitingOrders, month, unpaid, ratings, trips] = await Promise.all([
    prisma.order.findMany({
      where: { bath: { ownerId }, status: "awaiting_confirmation", confirmBy: { gt: now } },
      orderBy: { confirmBy: "asc" },
      select: { id: true, number: true, confirmBy: true, deliveryAt: true, pickupAt: true, addressText: true, selfPickup: true, orderTotal: true, rentTotal: true, extrasTotal: true, deliveryTotal: true, bath: { select: { title: true } }, lines: { select: { kind: true, title: true } } },
      take: 10,
    }),
    prisma.order.findMany({ where: { bath: { ownerId }, status: { in: [...ACTIVE] } }, orderBy: { deliveryAt: "asc" }, select: { id: true, number: true, status: true, deliveryAt: true, pickupAt: true, addressText: true, selfPickup: true, bath: { select: { title: true } }, lines: { where: { kind: { in: ["delivery", "pickup"] } }, select: { kind: true, title: true } } }, take: 20 }),
    prisma.calendarBlock.findMany({ where: { bathId: { in: ids }, startsAt: { lt: monthEnd > calEnd ? monthEnd : calEnd }, endsAt: { gt: monthStart < day0 ? monthStart : day0 } }, select: { bathId: true, kind: true, startsAt: true, endsAt: true, orderId: true } }),
    prisma.order.findMany({ where: { bathId: { in: ids }, status: "awaiting_confirmation", pickupAt: { gt: day0 }, deliveryAt: { lt: calEnd } }, select: { id: true, bathId: true, deliveryAt: true, pickupAt: true } }),
    statement(ownerId, monthStart, monthEnd),
    prisma.ledgerEntry.findMany({ where: { recipientId: ownerId, payoutId: null }, select: { kind: true, amount: true } }),
    ratingOf(ids),
    prisma.trip.findMany({ where: { order: { bath: { ownerId }, status: { in: [...ACTIVE] } } }, select: { orderId: true, leg: true, driverId: true } }),
  ]);

  const waitingIds = new Set(waitingOrders.map((o) => o.id));
  // Календарь 14 дней: заказ через платформу — тёмно-синий, вне платформы — дерево, ждёт ответа — золото.
  const calendar = baths.map((b) => {
    const cells: CellKind[] = [];
    for (let i = 0; i < 14; i++) {
      const a = new Date(day0.getTime() + i * DAY);
      const z = new Date(a.getTime() + DAY);
      const hit = blocks.filter((x) => x.bathId === b.id && x.startsAt < z && x.endsAt > a);
      if (hit.some((x) => x.kind === "service_order" && !waitingIds.has(x.orderId ?? ""))) cells.push("platform");
      else if (hit.some((x) => x.kind !== "service_order")) cells.push("outside");
      else if (waitingOrders.some((o) => o.bathId === b.id && o.deliveryAt < z && o.pickupAt > a)) cells.push("awaiting");
      else cells.push("free");
    }
    return { id: b.id, title: b.title, cells };
  });
  const days = Array.from({ length: 14 }, (_, i) => new Date(day0.getTime() + i * DAY));

  // Загрузка месяца: сколько дней хоть одна баня занята.
  let loadDays = 0;
  for (let i = 0; i < monthDays; i++) {
    const a = new Date(monthStart.getTime() + i * DAY);
    const z = new Date(a.getTime() + DAY);
    if (blocks.some((x) => x.startsAt < z && x.endsAt > a)) loadDays++;
  }
  // Загрузка на 30 дней вперёд в процентах — для совместимости с прежними отчётами.
  const horizon = new Date(now.getTime() + 30 * DAY);
  const busyMs = blocks.reduce((acc, b) => acc + Math.max(0, Math.min(b.endsAt.getTime(), horizon.getTime()) - Math.max(b.startsAt.getTime(), now.getTime())), 0);
  const load = ids.length ? Math.round((busyMs / (ids.length * 30 * DAY)) * 100) : 0;

  const reviews = [...ratings.values()];
  const reviewCount = reviews.reduce((a, r) => a + r.count, 0);
  const avg = reviewCount ? Math.round((reviews.reduce((a, r) => a + r.avg * r.count, 0) / reviewCount) * 10) / 10 : null;
  const unpaidTotal = unpaid.reduce((a, e) => a + (["penalty", "commission", "subscription", "driver_counter_price"].includes(e.kind) ? -1 : 1) * Number(e.amount), 0);

  const toOwner = (o: { rentTotal: number; extrasTotal: number; deliveryTotal: number }) => o.rentTotal + o.extrasTotal + o.deliveryTotal - ownerCommission(o.rentTotal + o.extrasTotal, tariff);

  // Выезды на сегодня; если сегодня пусто — ближайшие.
  type Ev = { at: Date; kind: "delivery" | "pickup"; orderId: string; number: number; bath: string; place: string; status: string; partner: boolean };
  const events: Ev[] = [];
  for (const o of upcoming) {
    const km = (k: string) => o.lines.find((l) => l.kind === k)?.title.match(/(\d+(?:[.,]\d+)?) км/)?.[1];
    const place = (k: string) => (o.selfPickup ? "самовывоз" : `${o.addressText.split(",")[0]}${km(k) ? `, ${km(k)} км` : ""}`);
    const partnerLeg = (leg: string) => trips.some((t) => t.orderId === o.id && t.leg === leg && t.driverId);
    if (o.status === "confirmed" && o.deliveryAt >= day0) events.push({ at: o.deliveryAt, kind: "delivery", orderId: o.id, number: o.number, bath: o.bath.title, place: place("delivery"), status: o.status, partner: partnerLeg("delivery") });
    if (o.pickupAt >= day0) events.push({ at: o.pickupAt, kind: "pickup", orderId: o.id, number: o.number, bath: o.bath.title, place: place("pickup"), status: o.status, partner: partnerLeg("pickup") });
  }
  events.sort((a, b) => a.at.getTime() - b.at.getTime());
  const today = events.filter((e) => e.at < todayEnd);

  return {
    tariff,
    awaiting: awaiting.map((o) => ({ ...o, toOwner: toOwner(o), extras: o.lines.filter((l) => l.kind === "extra" || l.kind === "branded_extra").map((l) => l.title.toLowerCase()) })),
    upcoming,
    load,
    loadDays,
    monthDays,
    monthStart,
    month: { total: month.summary.total, accrued: month.summary.accrued },
    period: { start: period.start, end: period.end },
    nextPayout: { amount: Math.max(0, unpaidTotal), at: period.end },
    rating: avg,
    reviewCount,
    calendar,
    days,
    today: today.length ? today : events.slice(0, 5),
    isToday: today.length > 0,
    hasBaths: allBaths.length > 0,
  };
}

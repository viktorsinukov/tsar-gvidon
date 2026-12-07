import "server-only";
import { prisma } from "@gvidon/db";
import { canReportNoDelivery, DEFAULT_SETTINGS, driverPenalty, driverWithdrawOutcome, replacementWindow } from "@gvidon/shared";
import { searchBaths, type SearchResult } from "./catalog";
import { orderPoint } from "./drivers";
import { settleBreach, writeEntries } from "./ledger";
import { refundOrder } from "./payments";
import { cancelTrips, createOrder, move, orderFor, systemMessage, type CreateError } from "./orders";
import { smsSender } from "./sms";

/**
 * Срывы (ТЗ 4.6, 10): владелец отказался или не привёз → «сорван», штраф 15 %, клиенту — замена.
 * Водитель отказался от рейса позже чем за сутки → штраф 5 000 ₽, после второго срыва — блокировка.
 */
export type BreachError = "not_found" | "wrong_status" | "too_early" | "too_late" | "act_started";

async function freeOrder(orderId: string) {
  await prisma.calendarBlock.deleteMany({ where: { orderId } });
  await cancelTrips(orderId, "Рейс отменён: заказ сорван. Он пропал из «Моих рейсов».");
}

async function notifyClient(phone: string, number: number, why: string) {
  await smsSender().send(phone, `Заказ №${number}: ${why} Мы подобрали замену — откройте заказ в кабинете.`).catch(() => undefined);
}

/** Владелец отказывается от подтверждённого заказа до доставки — это срыв. */
export async function ownerWithdraw(orderId: string, ownerId: string, reason: string): Promise<true | BreachError> {
  const l = await orderFor(orderId, ownerId);
  if (!l || l.as !== "owner") return "not_found";
  if (l.order.status !== "confirmed") return "wrong_status";
  if (l.order.deliveryAt <= new Date()) return "too_late";
  if (!(await move(orderId, ["confirmed"], "breached", ownerId, { cancelReason: reason }, { by: "owner", reason }))) return "wrong_status";
  await freeOrder(orderId);
  await settleBreach(orderId, ownerId, l.order.orderTotal);
  await refundOrder(orderId, l.order.orderTotal);
  await systemMessage(orderId, `Владелец отказался от заказа: ${reason}. Подберите замену на странице заказа.`);
  await notifyClient(l.order.client.phone, l.order.number, "владелец отказался от заказа.");
  return true;
}

/** Клиент: баню не привезли. Штраф — тому, кто вёз доставку (водителю портала или владельцу). */
export async function reportNoDelivery(orderId: string, clientId: string): Promise<true | BreachError> {
  const l = await orderFor(orderId, clientId);
  if (!l || l.as !== "client") return "not_found";
  const { order } = l;
  if (order.selfPickup || !["confirmed", "in_transit"].includes(order.status)) return "wrong_status";
  if (!canReportNoDelivery(order.status, order.deliveryAt, new Date())) return "too_early";
  if (await prisma.act.count({ where: { orderId, stage: "handover", status: "signed" } })) return "wrong_status";
  const deliveryTrip = order.trips.find((t) => t.leg === "delivery" && t.status === "assigned" && t.driverId);
  if (!(await move(orderId, ["confirmed", "in_transit"], "breached", clientId, { cancelReason: "Баню не привезли" }, { by: "client", reason: "no_delivery", driverId: deliveryTrip?.driverId ?? null }))) return "wrong_status";
  if (deliveryTrip?.driverId) {
    await penalizeDriver(deliveryTrip.driverId, orderId, `trip:${deliveryTrip.id}:no_show`);
    const owner = await prisma.user.findUnique({ where: { id: order.bath.ownerId }, select: { phone: true } });
    if (owner) await smsSender().send(owner.phone, `Заказ №${order.number}: водитель не привёз баню, заказ сорван. Штраф начислен водителю.`).catch(() => undefined);
  } else {
    await settleBreach(orderId, order.bath.ownerId, order.orderTotal);
  }
  await freeOrder(orderId);
  await refundOrder(orderId, order.orderTotal);
  await systemMessage(orderId, "Клиент сообщил, что баню не привезли. Заказ сорван — подберите замену на странице заказа.");
  await notifyClient(order.client.phone, order.number, "баню не привезли, заказ отмечен сорванным.");
  return true;
}

/** Срыв по факту (не привёз) — всегда штраф и счётчик срывов, после второго — блокировка. */
async function penalizeDriver(driverId: string, orderId: string, key: string) {
  const { driverNoShow, driverBlockAfterNoShows } = DEFAULT_SETTINGS.penalties;
  const written = await writeEntries(driverId, orderId, [driverPenalty(key, driverNoShow)]);
  if (!written) return;
  const p = await prisma.driverProfile.update({ where: { userId: driverId }, data: { noShowCount: { increment: 1 } }, select: { noShowCount: true } });
  if (p.noShowCount >= driverBlockAfterNoShows) await blockDriver(driverId);
}

async function blockDriver(driverId: string) {
  await prisma.driverProfile.update({ where: { userId: driverId }, data: { status: "blocked", onLine: false, moderationNote: "Блокировка: повторные срывы рейсов" } });
}

export type WithdrawResult = { penalty: number; blocked: boolean };

/** Водитель отказывается от взятого рейса: рейс снова в поиске, позже чем за сутки — штраф. */
export async function driverWithdraw(tripId: string, driverId: string): Promise<WithdrawResult | BreachError> {
  if (!/^[0-9a-f-]{36}$/i.test(tripId)) return "not_found";
  const trip = await prisma.trip.findUnique({ where: { id: tripId }, include: { order: { select: { id: true, number: true, status: true, deliveryAt: true, pickupAt: true, bath: { select: { title: true, owner: { select: { phone: true } } } } } } } });
  if (!trip || trip.driverId !== driverId) return "not_found";
  if (trip.status !== "assigned" || !["confirmed", "in_transit", "at_client", "pickup"].includes(trip.order.status)) return "wrong_status";
  const act = await prisma.act.count({ where: { orderId: trip.orderId, stage: trip.leg === "delivery" ? "handover" : "pickup" } });
  if (act || (trip.leg === "delivery" && trip.order.status !== "confirmed")) return "act_started";
  const at = trip.leg === "delivery" ? trip.order.deliveryAt : trip.order.pickupAt;
  const p = await prisma.driverProfile.findUnique({ where: { userId: driverId }, select: { noShowCount: true } });
  const out = driverWithdrawOutcome(at, new Date(), p?.noShowCount ?? 0);
  const r = await prisma.trip.updateMany({ where: { id: tripId, status: "assigned", driverId }, data: { status: "searching", driverId: null, price: null, assignedAt: null } });
  if (r.count === 0) return "wrong_status";
  if (out.penalty > 0) {
    await writeEntries(driverId, trip.orderId, [driverPenalty(`trip:${tripId}:withdraw:${trip.assignedAt?.getTime() ?? 0}`, out.penalty)]);
    await prisma.driverProfile.update({ where: { userId: driverId }, data: { noShowCount: out.noShowCount } });
    if (out.block) await blockDriver(driverId);
  }
  const what = trip.leg === "delivery" ? "доставки" : "забора";
  await systemMessage(trip.orderId, `Водитель отказался от ${what}. Ищем другого водителя.`);
  await smsSender().send(trip.order.bath.owner.phone, `Заказ №${trip.order.number}: водитель отказался от ${what} «${trip.order.bath.title}». Рейс снова в ленте — или повезите сами.`).catch(() => undefined);
  return { penalty: out.penalty, blocked: out.block };
}

/** Варианты замены для сорванного заказа: те же даты (или ближайшие), тот же адрес, другие бани. */
export async function replacementsFor(orderId: string, clientId: string): Promise<{ items: SearchResult[]; deliveryAt: Date; pickupAt: Date; shifted: boolean; replacedBy: string | null } | null> {
  const l = await orderFor(orderId, clientId);
  if (!l || l.as !== "client" || l.order.status !== "breached") return null;
  const replaced = l.order.events.find((e) => e.type === "replaced");
  const w = replacementWindow(l.order.deliveryAt, l.order.pickupAt, new Date());
  const replacedBy = replaced ? (((replaced.data ?? {}) as { newOrderId?: string }).newOrderId ?? null) : null;
  if (replacedBy) return { items: [], ...w, replacedBy };
  const point = l.order.selfPickup ? null : await orderPoint(orderId);
  const found = await searchBaths({ point, deliveryAt: w.deliveryAt, pickupAt: w.pickupAt, selfPickup: l.order.selfPickup, sort: "popular" });
  const items = typeof found === "string" ? [] : found.filter((b) => b.id !== l.order.bathId).slice(0, 3);
  return { items, ...w, replacedBy: null };
}

/** Забронировать замену в один клик: новый заказ с теми же адресом и датами. Допы — заново на странице бани. */
export async function bookReplacement(orderId: string, clientId: string, bathId: string): Promise<{ id: string } | { error: BreachError | CreateError }> {
  const r = await replacementsFor(orderId, clientId);
  if (!r) return { error: "not_found" };
  if (r.replacedBy) return { error: "wrong_status" };
  if (!r.items.some((b) => b.id === bathId)) return { error: "bath_not_found" };
  const l = (await orderFor(orderId, clientId))!;
  const point = l.order.selfPickup ? null : await orderPoint(orderId);
  const created = await createOrder(clientId, {
    bathId,
    deliveryAt: r.deliveryAt,
    pickupAt: r.pickupAt,
    selfPickup: l.order.selfPickup,
    address: point ? { text: l.order.addressText, ...point } : null,
    extras: [],
    comment: `Замена сорванного заказа №${l.order.number}`,
  });
  if ("error" in created) return created;
  await prisma.orderEvent.create({ data: { orderId, actorId: clientId, type: "replaced", data: { newOrderId: created.id } } });
  await systemMessage(orderId, "Клиент забронировал замену у другого владельца.");
  return created;
}

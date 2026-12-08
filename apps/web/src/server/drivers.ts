import "server-only";
import { prisma, type TripLeg } from "@gvidon/db";
import { canRevealPhone, driverNet, haversineKm, maskPhone, vehicleFits, ROAD_FACTOR } from "@gvidon/shared";
import { basePoint } from "./owner";
import { orderFor, systemMessage } from "./orders";
import { currentSession, type CurrentSession } from "./session";
import { wants } from "./notifyPrefs";
import { notifyUser } from "./push";
import { smsSender } from "./sms";

export interface DriverContext {
  session: CurrentSession;
  status: string;
  onLine: boolean;
}

export async function requireDriver(): Promise<DriverContext | null> {
  const session = await currentSession();
  if (!session || !session.roles.includes("driver")) return null;
  const p = await prisma.driverProfile.findUnique({ where: { userId: session.userId }, select: { status: true, onLine: true } });
  if (!p || p.status === "blocked") return null;
  return { session, status: p.status, onLine: p.onLine };
}

/** Документы, без которых водитель не проходит проверку (ТЗ 7). */
export const DRIVER_DOCS = { license_front: "Права — лицевая сторона", license_back: "Права — оборот", selfie_license: "Селфи с правами", self_employed: "Справка самозанятого или ИП" } as const;
export const VEHICLE_DOCS = {
  photo_front: "Спереди",
  photo_back: "Сзади",
  photo_left: "Слева",
  photo_right: "Справа",
  photo_towbar: "Фаркоп",
  photo_socket: "Розетка",
  sts_front: "СТС — лицевая сторона",
  sts_back: "СТС — оборот",
  osago: "Полис ОСАГО",
} as const;
export const REQUIRED_VEHICLE_DOCS = ["sts_front", "sts_back"] as const;

export async function docsOf(userId: string, vehicleId: string | null) {
  const rows = await prisma.mediaFile.findMany({
    where: { ownerUserId: userId, kind: "document", status: "ready", vehicleId, docType: { not: null } },
    orderBy: { createdAt: "asc" },
    select: { id: true, docType: true },
  });
  return rows.map((r) => ({ id: r.id, docType: r.docType as string, url: `/api/media/${r.id}` }));
}

/** Проверенные машины водителя — для «Взять» и фильтра «подходит моей машине». */
async function verifiedVehicles(driverId: string) {
  const v = await prisma.vehicle.findMany({ where: { driverId, status: "verified" }, select: { kind: true, towbar: true, maxTrailerKg: true } });
  return v.map((x) => ({ ...x, verified: true }));
}

export interface FeedItem {
  tripId: string;
  leg: TripLeg;
  bathTitle: string;
  bathWeightKg: number | null;
  from: string;
  to: string;
  km: number | null;
  at: string;
  net: number;
  fits: boolean;
  myOffer: { price: number; status: string } | null;
  /** Точки для карты ленты: стоянка бани и адрес клиента, округлённый примерно до километра — точный адрес водитель видит после назначения. */
  basePt: { lat: number; lng: number } | null;
  addrPt: { lat: number; lng: number } | null;
}

const rough = (p: { lat: number; lng: number } | null) => (p ? { lat: Math.round(p.lat * 100) / 100, lng: Math.round(p.lng * 100) / 100 } : null);

/** Лента: рейсы в поиске водителя в радиусе работы (по адресу клиента), сумма уже за вычетом комиссии 10 %. */
export async function feed(driverId: string): Promise<FeedItem[]> {
  const p = await prisma.driverProfile.findUnique({ where: { userId: driverId } });
  if (!p || p.status !== "verified" || !p.onLine) return [];
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT t.id FROM trips t
    JOIN orders o ON o.id = t.order_id
    JOIN baths b ON b.id = o.bath_id
    WHERE t.status = 'searching'
      AND o.status IN ('confirmed', 'in_transit', 'at_client', 'pickup')
      AND o.address_point IS NOT NULL
      AND o.client_id <> ${driverId}::uuid AND b.owner_id <> ${driverId}::uuid
      AND ST_DWithin(o.address_point, ST_SetSRID(ST_MakePoint(${p.baseLng}::float8, ${p.baseLat}::float8), 4326)::geography, ${p.radiusKm * 1000}::float8)
    ORDER BY o.delivery_at ASC
    LIMIT 100`;
  if (rows.length === 0) return [];
  const trips = await prisma.trip.findMany({
    where: { id: { in: rows.map((r) => r.id) } },
    include: {
      order: { select: { id: true, addressText: true, deliveryAt: true, pickupAt: true, bath: { select: { id: true, title: true, weightKg: true, baseAddress: true } } } },
      offers: { where: { driverId }, select: { price: true, status: true } },
    },
  });
  const vehicles = await verifiedVehicles(driverId);
  const items: FeedItem[] = [];
  for (const t of trips) {
    const base = await basePoint(t.order.bath.id);
    const addr = await orderPoint(t.order.id);
    const km = base && addr ? Math.ceil(haversineKm(base, addr) * ROAD_FACTOR) : null;
    const bathPlace = t.order.bath.baseAddress ?? "стоянка владельца";
    items.push({
      tripId: t.id,
      leg: t.leg,
      bathTitle: t.order.bath.title,
      bathWeightKg: t.order.bath.weightKg,
      from: t.leg === "delivery" ? bathPlace : t.order.addressText,
      to: t.leg === "delivery" ? t.order.addressText : bathPlace,
      km,
      at: (t.leg === "delivery" ? t.order.deliveryAt : t.order.pickupAt).toISOString(),
      net: driverNet(t.amount),
      fits: vehicleFits(t.order.bath.weightKg, vehicles),
      myOffer: t.offers[0] ? { price: t.offers[0].price, status: t.offers[0].status } : null,
      basePt: base,
      addrPt: rough(addr),
    });
  }
  return items.sort((a, b) => a.at.localeCompare(b.at));
}

export async function orderPoint(orderId: string): Promise<{ lat: number; lng: number } | null> {
  const r = await prisma.$queryRaw<{ lat: number; lng: number }[]>`
    SELECT ST_Y(address_point::geometry) AS lat, ST_X(address_point::geometry) AS lng FROM orders WHERE id = ${orderId}::uuid AND address_point IS NOT NULL`;
  return r[0] ?? null;
}

export type TripError = "not_found" | "not_verified" | "no_vehicle" | "taken" | "own_order" | "wrong_status";

async function canWork(driverId: string): Promise<TripError | null> {
  const p = await prisma.driverProfile.findUnique({ where: { userId: driverId }, select: { status: true } });
  if (p?.status !== "verified") return "not_verified";
  if ((await verifiedVehicles(driverId)).length === 0) return "no_vehicle";
  return null;
}

async function tripWithOrder(tripId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(tripId)) return null;
  return prisma.trip.findUnique({ where: { id: tripId }, include: { order: { select: { id: true, number: true, clientId: true, bath: { select: { ownerId: true, title: true, owner: { select: { phone: true } } } } } } } });
}

/** «Взять» — рейс достаётся первому принявшему (атомарно). */
export async function takeTrip(tripId: string, driverId: string): Promise<true | TripError> {
  const err = await canWork(driverId);
  if (err) return err;
  const t = await tripWithOrder(tripId);
  if (!t) return "not_found";
  if (t.order.clientId === driverId || t.order.bath.ownerId === driverId) return "own_order";
  const r = await prisma.trip.updateMany({ where: { id: tripId, status: "searching" }, data: { status: "assigned", driverId, price: t.amount, assignedAt: new Date() } });
  if (r.count === 0) return "taken";
  await prisma.tripOffer.updateMany({ where: { tripId, status: "pending" }, data: { status: "rejected" } });
  await systemMessage(t.orderId, `Водитель назначен на ${t.leg === "delivery" ? "доставку" : "забор"}.`);
  const what = t.leg === "delivery" ? "доставку" : "забор";
  if (await wants(t.order.bath.ownerId, "trips", "sms")) await smsSender().send(t.order.bath.owner.phone, `Заказ №${t.order.number}: водитель взял ${what} «${t.order.bath.title}».`).catch(() => undefined);
  await notifyUser(t.order.bath.ownerId, { title: `Водитель взял ${what}`, body: `Заказ №${t.order.number}, «${t.order.bath.title}»`, url: `/owner/orders/${t.orderId}` }, "trips");
  return true;
}

/** «Предложить цену» — встречная цена (до комиссии), решение за владельцем. */
export async function offerPrice(tripId: string, driverId: string, price: number): Promise<true | TripError> {
  const err = await canWork(driverId);
  if (err) return err;
  const t = await tripWithOrder(tripId);
  if (!t) return "not_found";
  if (t.status !== "searching") return "taken";
  if (t.order.clientId === driverId || t.order.bath.ownerId === driverId) return "own_order";
  await prisma.tripOffer.upsert({ where: { tripId_driverId: { tripId, driverId } }, create: { tripId, driverId, price }, update: { price, status: "pending" } });
  if (await wants(t.order.bath.ownerId, "trips", "sms")) await smsSender().send(t.order.bath.owner.phone, `Заказ №${t.order.number}: водитель предлагает ${Math.round(price / 100)} ₽ за ${t.leg === "delivery" ? "доставку" : "забор"}. Решите в кабинете.`).catch(() => undefined);
  await notifyUser(t.order.bath.ownerId, { title: "Встречная цена водителя", body: `Заказ №${t.order.number}: ${Math.round(price / 100)} ₽ — решите в кабинете`, url: `/owner/orders/${t.orderId}` }, "trips");
  return true;
}

/** Владелец: искать водителя портала на плечо (или снять поиск). */
export async function setLegMode(orderId: string, ownerId: string, leg: TripLeg, mode: "self" | "portal"): Promise<true | TripError> {
  const l = await orderFor(orderId, ownerId);
  if (!l || l.as !== "owner") return "not_found";
  if (l.order.selfPickup || !["confirmed", "in_transit", "at_client", "pickup"].includes(l.order.status)) return "wrong_status";
  const line = l.order.lines.find((x) => x.kind === leg);
  if (!line) return "wrong_status";
  const trip = await prisma.trip.findUnique({ where: { orderId_leg: { orderId, leg } } });
  if (mode === "portal") {
    // Плечо, по которому владелец уже начал работу (выехал или составляет акт), водителю не отдаётся.
    if (leg === "delivery" && l.order.status !== "confirmed") return "wrong_status";
    const actStarted = await prisma.act.count({ where: { orderId, stage: leg === "delivery" ? "handover" : "pickup" } });
    if (actStarted) return "wrong_status";
    if (trip && trip.status !== "cancelled") return true;
    if (trip) await prisma.trip.update({ where: { id: trip.id }, data: { status: "searching", driverId: null, price: null, assignedAt: null } });
    else await prisma.trip.create({ data: { orderId, leg, amount: line.total } });
    return true;
  }
  if (!trip || trip.status === "cancelled") return true;
  if (trip.status !== "searching") return "taken";
  await prisma.trip.update({ where: { id: trip.id }, data: { status: "cancelled" } });
  await prisma.tripOffer.updateMany({ where: { tripId: trip.id, status: "pending" }, data: { status: "rejected" } });
  return true;
}

/** Владелец принимает или отклоняет встречную цену. */
export async function decideOffer(offerId: string, ownerId: string, accept: boolean): Promise<true | TripError> {
  if (!/^[0-9a-f-]{36}$/i.test(offerId)) return "not_found";
  const offer = await prisma.tripOffer.findUnique({ where: { id: offerId }, include: { trip: { include: { order: { select: { id: true, bath: { select: { ownerId: true } } } } } } } });
  if (!offer || offer.trip.order.bath.ownerId !== ownerId) return "not_found";
  if (offer.status !== "pending") return "wrong_status";
  if (!accept) {
    await prisma.tripOffer.update({ where: { id: offerId }, data: { status: "rejected" } });
    return true;
  }
  const r = await prisma.trip.updateMany({ where: { id: offer.tripId, status: "searching" }, data: { status: "assigned", driverId: offer.driverId, price: offer.price, assignedAt: new Date() } });
  if (r.count === 0) return "taken";
  await prisma.$transaction([
    prisma.tripOffer.update({ where: { id: offerId }, data: { status: "accepted" } }),
    prisma.tripOffer.updateMany({ where: { tripId: offer.tripId, status: "pending" }, data: { status: "rejected" } }),
  ]);
  await systemMessage(offer.trip.orderId, `Водитель назначен на ${offer.trip.leg === "delivery" ? "доставку" : "забор"}.`);
  return true;
}

/** Логистика заказа для экрана владельца. */
export async function logisticsFor(orderId: string) {
  const trips = await prisma.trip.findMany({ where: { orderId }, include: { offers: { where: { status: "pending" }, orderBy: { price: "asc" } } } });
  const driverIds = [...new Set(trips.flatMap((t) => [t.driverId, ...t.offers.map((o) => o.driverId)]).filter((x): x is string => !!x))];
  const users = await prisma.user.findMany({ where: { id: { in: driverIds } }, select: { id: true, name: true, phone: true } });
  const byId = new Map(users.map((u) => [u.id, u]));
  return trips.map((t) => ({
    leg: t.leg,
    status: t.status,
    amount: t.amount,
    price: t.price,
    driver: t.driverId ? { name: byId.get(t.driverId)?.name ?? "Водитель", phone: maskPhone(byId.get(t.driverId)?.phone ?? "") } : null,
    offers: t.offers.map((o) => ({ id: o.id, price: o.price, driverName: byId.get(o.driverId)?.name ?? "Водитель" })),
  }));
}

/** Мои рейсы: ближайший — первым; телефон клиента — за 3 ч до доставки. */
export async function myTrips(driverId: string) {
  const trips = await prisma.trip.findMany({
    where: { driverId, status: { in: ["assigned", "done"] } },
    include: { order: { select: { id: true, number: true, status: true, addressText: true, deliveryAt: true, pickupAt: true, client: { select: { phone: true, name: true } }, bath: { select: { id: true, ownerId: true, title: true, baseAddress: true, weightKg: true } } } } },
  });
  const now = new Date();
  const points = new Map<string, { base: { lat: number; lng: number } | null; addr: { lat: number; lng: number } | null }>();
  for (const t of trips) if (!points.has(t.order.id)) points.set(t.order.id, { base: await basePoint(t.order.bath.id), addr: await orderPoint(t.order.id) });
  return trips
    .map((t) => {
      const pt = points.get(t.order.id);
      const km = pt?.base && pt.addr ? Math.ceil(haversineKm(pt.base, pt.addr) * ROAD_FACTOR) : null;
      const at = t.leg === "delivery" ? t.order.deliveryAt : t.order.pickupAt;
      const reveal = canRevealPhone(now, t.order.deliveryAt) && t.status === "assigned";
      return {
        tripId: t.id,
        orderId: t.order.id,
        number: t.order.number,
        leg: t.leg,
        status: t.status,
        orderStatus: t.order.status,
        bathTitle: t.order.bath.title,
        address: t.order.addressText,
        returnTo: t.order.bath.baseAddress ?? "стоянка владельца",
        at: at.toISOString(),
        net: driverNet(t.price ?? t.amount),
        km,
        base: pt?.base ?? null,
        addr: pt?.addr ?? null,
        ownerId: t.order.bath.ownerId,
        bathWeightKg: t.order.bath.weightKg,
        client: { name: t.order.client.name ?? "Клиент", phone: reveal ? t.order.client.phone : maskPhone(t.order.client.phone), revealed: reveal },
      };
    })
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** Напоминание об окончании ОСАГО за 14 дней (ТЗ 7, 10). */
export async function remindOsago(now = new Date()): Promise<number> {
  const due = await prisma.vehicle.findMany({
    where: { osagoUntil: { lte: new Date(now.getTime() + 14 * 86_400_000), gt: now }, osagoRemindedAt: null },
    select: { id: true, plate: true, osagoUntil: true, driver: { select: { phone: true } } },
    take: 200,
  });
  for (const v of due) {
    const r = await prisma.vehicle.updateMany({ where: { id: v.id, osagoRemindedAt: null }, data: { osagoRemindedAt: now } });
    if (r.count) await smsSender().send(v.driver.phone, `ОСАГО на ${v.plate} заканчивается ${v.osagoUntil?.toLocaleDateString("ru-RU")}. Обновите полис в кабинете водителя.`).catch(() => undefined);
  }
  return due.length;
}

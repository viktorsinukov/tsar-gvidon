import "server-only";
import { prisma, type Prisma } from "@gvidon/db";
import { batherMaySeeHealth, batherNet, filterContacts, HEALTH_VIEW_AFTER_MS, haversineKm } from "@gvidon/shared";
import { decryptFieldText, encryptField } from "@gvidon/shared/server";
import { keyring } from "./keyring";
import { refundToCard, startSimplePayment } from "./pay/flow";
import { paymentProvider, type PaymentProvider } from "./pay/provider";
import { notifyUser } from "./push";
import { currentSession } from "./session";
import { writeEntries } from "./ledger";

/* ───────── Мастер (кабинет банщика) ───────── */

export async function requireBather() {
  const session = await currentSession();
  if (!session || !session.roles.includes("bather")) return null;
  const p = await prisma.batherProfile.findUnique({ where: { userId: session.userId } });
  if (!p || p.status === "blocked") return null;
  return { session, profile: p };
}

export interface BatherService {
  title: string;
  priceFrom: number;
}

export const DEFAULT_SERVICES: BatherService[] = [
  { title: "Классическое парение, 1 человек", priceFrom: 2500 },
  { title: "Банщик на весь вечер, 3 ч", priceFrom: 7500 },
  { title: "Медовое / солевое парение", priceFrom: 3500 },
  { title: "Аромапарение", priceFrom: 3000 },
  { title: "Мягкое парение для новичков и пожилых", priceFrom: 2500 },
  { title: "Скраб, обёртывание", priceFrom: 2000 },
];
export const BRINGS = ["Свои веники (дуб, берёза, эвкалипт)", "Травы и эфирные масла", "Шапки и подстилки", "Скрабы и мёд", "Травяной чай"];

export function servicesOf(json: unknown): BatherService[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((x): x is BatherService => !!x && typeof x === "object" && typeof (x as BatherService).title === "string" && typeof (x as BatherService).priceFrom === "number")
    .slice(0, 12)
    .map((x) => ({ title: x.title.slice(0, 80), priceFrom: Math.max(0, Math.min(500_000, Math.round(x.priceFrom))) }));
}

/** «Стать банщиком»: анкета без модерации — квалификацию подтверждают отзывы; заблокировать может администратор. */
export async function becomeBather(userId: string, input: { name: string; cityName: string; lat: number; lng: number; radiusKm: number; experienceYears: number; about: string }) {
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { name: input.name } }),
    prisma.userRole.upsert({ where: { userId_role: { userId, role: "bather" } }, create: { userId, role: "bather" }, update: {} }),
    prisma.batherProfile.upsert({
      where: { userId },
      create: { userId, cityName: input.cityName, baseLat: input.lat, baseLng: input.lng, radiusKm: input.radiusKm, experienceYears: input.experienceYears, about: input.about || null, services: DEFAULT_SERVICES as unknown as Prisma.InputJsonValue, brings: BRINGS.slice(0, 3) },
      update: { cityName: input.cityName, baseLat: input.lat, baseLng: input.lng, radiusKm: input.radiusKm, experienceYears: input.experienceYears, about: input.about || null },
    }),
  ]);
}

export async function batherRating(batherIds: string[]) {
  if (!batherIds.length) return new Map<string, { avg: number; count: number }>();
  const rows = await prisma.batherReview.groupBy({ by: ["batherId"], where: { batherId: { in: batherIds } }, _avg: { rating: true }, _count: true });
  return new Map(rows.map((r) => [r.batherId, { avg: Math.round((r._avg.rating ?? 0) * 10) / 10, count: r._count }]));
}

/* ───────── Заявка к заказу бани ───────── */

const DAY = 86_400_000;

/** Владелец подтвердил баню, в корзине была заявка на банщика — открываем заявку и зовём мастеров рядом. */
export async function openRequestForOrder(orderId: string) {
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, number: true, clientId: true, deliveryAt: true, pickupAt: true, addressText: true, selfPickup: true, bath: { select: { heatMinutes: true, title: true } }, lines: { where: { kind: "bather" }, select: { meta: true } } },
  });
  const line = o?.lines[0];
  if (!o || !line) return null;
  const meta = line.meta as { hours?: number; adults?: number; kids?: number };
  const point = await prisma.$queryRaw<{ lat: number; lng: number }[]>`SELECT ST_Y(address_point::geometry) AS lat, ST_X(address_point::geometry) AS lng FROM orders WHERE id = ${orderId}::uuid AND address_point IS NOT NULL`;
  const at = new Date(o.deliveryAt.getTime() + (o.bath.heatMinutes ?? 60) * 60_000);
  const expiresAt = new Date(Math.max(Date.now() + 3_600_000, at.getTime() - 2 * DAY));
  const req = await prisma.batherRequest.upsert({
    where: { orderId },
    create: { orderId, clientId: o.clientId, hours: meta.hours ?? 2, adults: meta.adults ?? 2, kids: meta.kids ?? 0, at, place: o.selfPickup ? "самовывоз" : (o.addressText.split(",")[0] ?? ""), lat: point[0]?.lat ?? null, lng: point[0]?.lng ?? null, expiresAt },
    update: {},
  });
  // Мастера на линии, в чей радиус попадает адрес, — пуш о новой заявке
  const bathers = await prisma.batherProfile.findMany({ where: { status: "verified", onLine: true }, select: { userId: true, baseLat: true, baseLng: true, radiusKm: true } });
  for (const b of bathers) {
    if (b.userId === o.clientId) continue;
    if (req.lat !== null && req.lng !== null && haversineKm({ lat: b.baseLat, lng: b.baseLng }, { lat: req.lat, lng: req.lng }) > b.radiusKm) continue;
    await notifyUser(b.userId, { title: "Новая заявка на парение", body: `${req.hours} ч · ${req.adults} взр. · ${req.place}`, url: "/master/requests" }, "bather").catch(() => undefined);
  }
  return req;
}

/** Заказ бани отменён или сорван: заявка закрывается, оплаченный мастер — возврат клиенту полностью. */
export async function cancelRequestForOrder(orderId: string) {
  const r = await prisma.batherRequest.findUnique({ where: { orderId }, include: { offers: { where: { status: "accepted" } } } });
  if (!r || r.status === "cancelled" || r.status === "done") return;
  await prisma.$transaction([prisma.batherRequest.update({ where: { id: r.id }, data: { status: "cancelled" } }), prisma.batherHealthForm.deleteMany({ where: { requestId: r.id } })]);
  for (const off of r.offers) {
    if (off.paymentId) {
      await refundToCard(off.paymentId, off.price, `bather-order-cancel:${off.id}`, "Возврат за банщика: заказ бани отменён").catch((e: unknown) => console.error("bather refund", e));
      await prisma.payment.updateMany({ where: { id: off.paymentId, status: "paid" }, data: { status: "refunded", refunded: off.price } });
    }
    await notifyUser(off.batherId, { title: "Заказ отменён", body: "Баню отменили — выезд не нужен, предложение закрыто", url: "/master/jobs" }, "bather").catch(() => undefined);
  }
}

/** Баню сдали — парение состоялось: мастеру начисление за вычетом комиссии, анкета здоровья удаляется. */
export async function completeRequestForOrder(orderId: string) {
  const r = await prisma.batherRequest.findUnique({ where: { orderId }, include: { offers: { where: { status: "accepted" } } } });
  if (!r || r.status !== "accepted") return;
  const off = r.offers[0];
  if (off) {
    const commission = off.price - batherNet(off.price);
    await writeEntries(off.batherId, orderId, [
      { kind: "steam", amount: off.price, key: `bather:${off.id}:steam` },
      ...(commission > 0 ? [{ kind: "commission" as const, amount: commission, key: `bather:${off.id}:commission` }] : []),
    ]);
  }
  await prisma.$transaction([prisma.batherRequest.update({ where: { id: r.id }, data: { status: "done" } }), prisma.batherHealthForm.deleteMany({ where: { requestId: r.id } })]);
}

/* ───────── Анкета здоровья гостей ───────── */

export interface HealthGuest {
  name: string;
  age: string;
  heart: string;
  pregnancy: string;
  allergy: string;
  ill: string;
  experience: string;
}

const hctx = (id: string) => `bather_health:${id}`;

/** Анкета хранится зашифрованной в отдельной таблице, с согласием клиента, и удаляется после визита. */
export async function saveHealth(clientId: string, requestId: string, guests: HealthGuest[]) {
  const r = await prisma.batherRequest.findFirst({ where: { id: requestId, clientId, status: { in: ["open", "accepted"] } }, select: { id: true } });
  if (!r) return false;
  const dataEnc = new Uint8Array(encryptField(keyring(), JSON.stringify(guests), hctx(r.id)));
  const now = new Date();
  await prisma.$transaction([
    prisma.batherHealthForm.upsert({ where: { requestId: r.id }, create: { requestId: r.id, dataEnc, consentAt: now }, update: { dataEnc, consentAt: now } }),
    prisma.consent.create({ data: { userId: clientId, kind: "health_data", version: "bather-health-2026-12" } }),
  ]);
  return true;
}

/** Расшифровать анкету. Только для клиента — владельца заявки; мастер читает через viewHealthAsBather (с записью в журнал). */
export function readHealth(requestId: string, form: { dataEnc: Uint8Array } | null | undefined): HealthGuest[] {
  if (!form || form.dataEnc.length === 0) return [];
  try {
    return JSON.parse(decryptFieldText(keyring(), form.dataEnc, hctx(requestId))) as HealthGuest[];
  } catch {
    return [];
  }
}

/**
 * Анкета глазами мастера: только выбранный (принятое предложение), только пока заявка активна и не позже суток после начала.
 * Каждый показ записывается в журнал health_access_log.
 */
export async function viewHealthAsBather(requestId: string, batherId: string): Promise<HealthGuest[]> {
  const r = await prisma.batherRequest.findUnique({
    where: { id: requestId },
    select: { id: true, status: true, at: true, offers: { where: { batherId, status: "accepted" }, select: { id: true } }, healthForm: { select: { dataEnc: true } } },
  });
  if (!r?.healthForm || !batherMaySeeHealth({ requestStatus: r.status, at: r.at, viewerIsChosenBather: r.offers.length > 0 })) return [];
  const guests = readHealth(r.id, r.healthForm);
  if (guests.length) await prisma.healthAccessLog.create({ data: { requestId: r.id, viewerId: batherId, viewerRole: "bather" } });
  return guests;
}

/** Хвосты: анкеты закрытых, отменённых, завершённых и давно прошедших заявок удаляются. */
export async function purgeHealthForms(now = new Date()): Promise<number> {
  const r = await prisma.batherHealthForm.deleteMany({
    where: { request: { OR: [{ status: { notIn: ["open", "accepted"] } }, { at: { lt: new Date(now.getTime() - HEALTH_VIEW_AFTER_MS) } }] } },
  });
  return r.count;
}

/* ───────── Предложения мастеров ───────── */

export type BatherError = "not_found" | "closed" | "own" | "too_far" | "wrong_status" | "bad_price" | "payment_unavailable";

/** Заявки для мастера: открытые в его радиусе и дни работы, плюс те, где он уже предложил цену. */
export async function requestsForBather(batherId: string, profile: { baseLat: number; baseLng: number; radiusKm: number; days: number[] }) {
  const now = new Date();
  const rows = await prisma.batherRequest.findMany({
    where: { OR: [{ status: "open", expiresAt: { gt: now }, at: { gt: now } }, { offers: { some: { batherId } } }] },
    orderBy: { at: "asc" },
    take: 100,
    include: { offers: { select: { id: true, batherId: true, price: true, status: true, includes: true, message: true } }, healthForm: { select: { requestId: true } } },
  });
  const orders = await prisma.order.findMany({ where: { id: { in: rows.map((r) => r.orderId) } }, select: { id: true, number: true, clientId: true, deliveryAt: true, addressText: true, bath: { select: { title: true, type: true, checklist: true, heatMinutes: true } }, lines: { where: { kind: "extra" }, select: { title: true } } } });
  const clients = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.clientId) } }, select: { id: true, name: true } });
  return rows
    .map((r) => {
      const km = r.lat !== null && r.lng !== null ? haversineKm({ lat: profile.baseLat, lng: profile.baseLng }, { lat: r.lat, lng: r.lng }) : null;
      const mine = r.offers.find((o) => o.batherId === batherId) ?? null;
      const wd = ((new Date(r.at.getTime() + 3 * 3_600_000).getUTCDay() + 6) % 7) + 1;
      return { r, km, mine, others: r.offers.filter((o) => o.batherId !== batherId && o.status !== "withdrawn").length, order: orders.find((o) => o.id === r.orderId) ?? null, client: clients.find((c) => c.id === r.clientId)?.name ?? null, dayOk: profile.days.includes(wd) };
    })
    .filter((x) => x.mine || (x.r.clientId !== batherId && (x.km === null || x.km <= profile.radiusKm) && x.dayOk));
}

export async function makeOffer(batherId: string, requestId: string, input: { price: number; includes: string[]; message: string }): Promise<{ id: string } | BatherError> {
  const r = await prisma.batherRequest.findUnique({ where: { id: requestId } });
  if (!r) return "not_found";
  if (r.status !== "open" || r.expiresAt < new Date()) return "closed";
  if (r.clientId === batherId) return "own";
  if (input.price < 50_000 || input.price > 10_000_000) return "bad_price";
  const p = await prisma.batherProfile.findUnique({ where: { userId: batherId } });
  if (!p) return "not_found";
  if (r.lat !== null && r.lng !== null && haversineKm({ lat: p.baseLat, lng: p.baseLng }, { lat: r.lat, lng: r.lng }) > p.radiusKm) return "too_far";
  const offer = await prisma.batherOffer.upsert({
    where: { requestId_batherId: { requestId, batherId } },
    create: { requestId, batherId, price: input.price, includes: input.includes.slice(0, 10), message: input.message || null },
    update: { price: input.price, includes: input.includes.slice(0, 10), message: input.message || null, status: "pending" },
  });
  const order = await prisma.order.findUnique({ where: { id: r.orderId }, select: { number: true } });
  await notifyUser(r.clientId, { title: "Банщик прислал цену", body: `Заказ №${order?.number ?? ""}: ${Math.round(input.price / 100)} ₽ — сравните предложения`, url: "/account/bather" }, "bather").catch(() => undefined);
  return { id: offer.id };
}

export async function withdrawOffer(batherId: string, offerId: string): Promise<true | BatherError> {
  const r = await prisma.batherOffer.updateMany({ where: { id: offerId, batherId, status: "pending" }, data: { status: "withdrawn" } });
  return r.count ? true : "wrong_status";
}

/** Заявки клиента с предложениями мастеров, их рейтингом и отзывами. */
export async function clientRequests(clientId: string) {
  const rows = await prisma.batherRequest.findMany({ where: { clientId }, orderBy: { at: "desc" }, take: 20, include: { healthForm: { select: { dataEnc: true } }, offers: { where: { status: { not: "withdrawn" } }, orderBy: { price: "asc" }, include: { review: { select: { rating: true, text: true } } } } } });
  const batherIds = [...new Set(rows.flatMap((r) => r.offers.map((o) => o.batherId)))];
  const [profiles, users, ratings, orders] = await Promise.all([
    prisma.batherProfile.findMany({ where: { userId: { in: batherIds } }, select: { userId: true, title: true, experienceYears: true, cityName: true, about: true } }),
    prisma.user.findMany({ where: { id: { in: batherIds } }, select: { id: true, name: true } }),
    batherRating(batherIds),
    prisma.order.findMany({ where: { id: { in: rows.map((r) => r.orderId) } }, select: { id: true, number: true, status: true } }),
  ]);
  return rows.map((r) => ({
    ...r,
    order: orders.find((o) => o.id === r.orderId) ?? null,
    health: readHealth(r.id, r.healthForm),
    offers: r.offers.map((o) => ({
      ...o,
      name: users.find((u) => u.id === o.batherId)?.name ?? "Мастер",
      profile: profiles.find((p) => p.userId === o.batherId) ?? null,
      rating: ratings.get(o.batherId) ?? null,
    })),
  }));
}

/**
 * Клиент выбирает мастера и оплачивает: остальные предложения закрываются.
 * Режим test — оплата проходит сразу. ЮKassa / песочница — платёж «ждёт оплаты», предложение пока остаётся
 * в списке; выбор закрепляется после оплаты (batherPaid). Ответ — ссылка на страницу оплаты.
 */
export async function acceptOffer(clientId: string, offerId: string, method: "card" | "sbp", provider: PaymentProvider = paymentProvider()): Promise<{ confirmationUrl: string | null } | BatherError> {
  const off = await prisma.batherOffer.findUnique({ where: { id: offerId }, include: { request: true } });
  if (!off || off.request.clientId !== clientId) return "not_found";
  if (off.request.status !== "open" || off.status !== "pending") return "wrong_status";
  if (provider.async) {
    const pay = await prisma.payment.create({ data: { clientId, purpose: "bather", method, amount: off.price, provider: provider.name, status: "pending" } });
    await prisma.batherOffer.update({ where: { id: off.id }, data: { paymentId: pay.id } });
    try {
      const url = await startSimplePayment(pay.id, { description: "Банщик к заказу «Царь Гвидон»", returnPath: `/account/orders/${off.request.orderId}`, items: [{ title: "Услуги банщика с выездом", kop: off.price, qty: 1 }] }, provider);
      return { confirmationUrl: url };
    } catch (e) {
      console.error("bather payment start", e);
      await prisma.payment.update({ where: { id: pay.id }, data: { status: "canceled" } });
      await batherUnpaid(pay.id);
      return "payment_unavailable";
    }
  }
  const ok = await closeChoice(off.id, off.requestId, null, clientId, method, off.price);
  if (!ok) return "wrong_status";
  await notifyUser(off.batherId, { title: "Вас выбрали!", body: "Клиент оплатил парение — детали в «Выездах»", url: "/master/jobs" }, "bather").catch(() => undefined);
  return { confirmationUrl: null };
}

/** Закрепить выбор мастера: заявка «выбран», предложение принято, остальные отклонены. */
async function closeChoice(offerId: string, requestId: string, paymentId: string | null, clientId: string, method: "card" | "sbp", price: number): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const moved = await tx.batherRequest.updateMany({ where: { id: requestId, status: "open" }, data: { status: "accepted", acceptedOfferId: offerId } });
    if (moved.count === 0) return false;
    const payId = paymentId ?? (await tx.payment.create({ data: { clientId, purpose: "bather", method, amount: price } })).id;
    await tx.batherOffer.update({ where: { id: offerId }, data: { status: "accepted", paymentId: payId } });
    await tx.batherOffer.updateMany({ where: { requestId, id: { not: offerId }, status: "pending" }, data: { status: "rejected" } });
    return true;
  });
}

/** Оплата банщика прошла (ЮKassa / песочница). Если выбор уже невозможен — деньги назад. */
export async function batherPaid(paymentId: string) {
  const off = await prisma.batherOffer.findFirst({ where: { paymentId, status: "pending" }, include: { request: true } });
  if (!off) return;
  const ok = off.request.status === "open" && (await closeChoice(off.id, off.requestId, paymentId, off.request.clientId, "card", off.price));
  if (!ok) {
    await refundToCard(paymentId, off.price, `bather-refund:${paymentId}`, "Возврат: мастер уже недоступен").catch((e: unknown) => console.error("bather refund", e));
    await prisma.payment.update({ where: { id: paymentId }, data: { status: "refunded", refunded: off.price } });
    await prisma.batherOffer.updateMany({ where: { id: off.id, paymentId }, data: { paymentId: null } });
    return;
  }
  await notifyUser(off.batherId, { title: "Вас выбрали!", body: "Клиент оплатил парение — детали в «Выездах»", url: "/master/jobs" }, "bather").catch(() => undefined);
}

/** Оплата банщика не прошла: предложение остаётся в списке, можно выбрать снова. */
export async function batherUnpaid(paymentId: string) {
  await prisma.batherOffer.updateMany({ where: { paymentId, status: "pending" }, data: { paymentId: null } });
}

export async function rejectOffer(clientId: string, offerId: string): Promise<true | BatherError> {
  const r = await prisma.batherOffer.updateMany({ where: { id: offerId, status: "pending", request: { clientId, status: "open" } }, data: { status: "rejected" } });
  return r.count ? true : "wrong_status";
}

/** «Отменить выбор»: раньше чем за сутки до парения — деньги назад, заявка снова открыта. */
export async function cancelChoice(clientId: string, requestId: string): Promise<true | BatherError> {
  const r = await prisma.batherRequest.findFirst({ where: { id: requestId, clientId, status: "accepted" }, include: { offers: { where: { status: "accepted" } } } });
  if (!r) return "not_found";
  if (r.at.getTime() - Date.now() < DAY) return "closed";
  const off = r.offers[0];
  await prisma.$transaction(async (tx) => {
    await tx.batherRequest.update({ where: { id: r.id }, data: { status: "open", acceptedOfferId: null, expiresAt: new Date(Math.max(Date.now() + 3_600_000, r.at.getTime() - DAY)) } });
    if (off) {
      await tx.batherOffer.update({ where: { id: off.id }, data: { status: "rejected" } });
    }
  });
  if (off?.paymentId) {
    await refundToCard(off.paymentId, off.price, `bather-cancel:${off.id}`, "Возврат за банщика").catch((e: unknown) => console.error("bather refund", e));
    await prisma.payment.updateMany({ where: { id: off.paymentId }, data: { status: "refunded", refunded: off.price } });
  }
  if (off) await notifyUser(off.batherId, { title: "Клиент отменил выбор", body: "Выезд отменён, деньги вернулись клиенту", url: "/master/jobs" }, "bather").catch(() => undefined);
  return true;
}

/** Чат клиента с мастером по заявке — только через платформу, контакты скрываются. */
export async function batherThread(requestId: string, clientId: string, batherId: string): Promise<string | null> {
  const r = await prisma.batherRequest.findFirst({ where: { id: requestId, clientId }, select: { id: true } });
  if (!r) return null;
  const t = await prisma.chatThread.findFirst({ where: { requestId, AND: [{ members: { some: { userId: clientId } } }, { members: { some: { userId: batherId } } }] }, select: { id: true } });
  if (t) return t.id;
  const created = await prisma.chatThread.create({
    data: { requestId, members: { create: [{ userId: clientId, role: "client" }, { userId: batherId, role: "bather" }] }, messages: { create: { text: "Чат с банщиком по заявке. Телефоны и оплата — только через «Царь Гвидон»." } } },
  });
  return created.id;
}

/** Выезды мастера: принятые предложения. */
export async function jobsFor(batherId: string) {
  const offers = await prisma.batherOffer.findMany({ where: { batherId, status: "accepted" }, include: { request: { include: { healthForm: { select: { requestId: true } } } }, review: true }, orderBy: { createdAt: "desc" }, take: 50 });
  const orders = await prisma.order.findMany({ where: { id: { in: offers.map((o) => o.request.orderId) } }, select: { id: true, number: true, status: true, deliveryAt: true, addressText: true, clientId: true } });
  // Анкету здесь не расшифровываем: мастер открывает её на странице заявки, и просмотр попадает в журнал
  return offers.map((o) => ({ ...o, order: orders.find((x) => x.id === o.request.orderId) ?? null, hasHealth: Boolean(o.request.healthForm) }));
}

export async function reviewBather(clientId: string, offerId: string, rating: number, text: string): Promise<true | BatherError> {
  const off = await prisma.batherOffer.findFirst({ where: { id: offerId, status: "accepted", request: { clientId, status: "done" } }, select: { id: true, batherId: true } });
  if (!off) return "not_found";
  try {
    await prisma.batherReview.create({ data: { offerId: off.id, batherId: off.batherId, clientId, rating, text: text ? filterContacts(text).text : null } });
  } catch {
    return "wrong_status";
  }
  return true;
}

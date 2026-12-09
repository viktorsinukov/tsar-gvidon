import "server-only";
import { randomUUID } from "node:crypto";
import { prisma, Prisma, type OrderStatus } from "@gvidon/db";
import {
  assertTransition,
  canRevealPhone,
  cancellationBand,
  cancellationSchedule,
  CHAT_PLACEHOLDER,
  DEFAULT_SETTINGS,
  filterContacts,
  formatRub,
  maskPhone,
  discountDelivery,
  quoteBath,
  type Quote,
} from "@gvidon/shared";
import { checkLeadTime, inDeliveryZone, publicBath, straightKmFor } from "./catalog";
import { publicBrand } from "./brand";
import { giftFor } from "./reviews";
import { settleBreach, settleCancellation } from "./ledger";
import { alert } from "./alerts";
import { refundOrder } from "./payments";
import { paymentProvider, type PaymentProvider } from "./pay/provider";
import { PAY_WINDOW_MIN, settleGroupPayment, startPayment, sweepUnpaid } from "./pay/flow";
import { wants } from "./notifyPrefs";
import { notifyUser } from "./push";
import { smsSender } from "./sms";

const CONFIRM_MS = DEFAULT_SETTINGS.timers.ownerConfirmMinutes * 60_000;
const MAX_PENDING_PER_CLIENT = 5;

export const STATUS_TEXT: Record<OrderStatus, string> = {
  awaiting_payment: "Ждёт оплаты",
  awaiting_confirmation: "Ждёт подтверждения",
  confirmed: "Подтверждён",
  in_transit: "В пути",
  at_client: "У клиента",
  pickup: "На заборе",
  returned: "Сдан",
  completed: "Завершён",
  cancelled: "Отменён",
  breached: "Владелец не ответил",
};

export interface OrderInput {
  bathId: string;
  deliveryAt: Date;
  pickupAt: Date;
  selfPickup: boolean;
  address: { text: string; lat: number; lng: number } | null;
  extras: { id: string; qty: number }[];
  comment: string;
  /** Фирменные допы владельца (вкладка «★ Фирменные»): код позиции и количество. */
  brand?: { code: string; qty: number }[];
}

export type CreateError =
  | "bath_not_found"
  | "own_bath"
  | "lead_time"
  | "out_of_zone"
  | "need_address"
  | "dates_taken"
  | "too_many_pending"
  | "bad_extra"
  | "bad_payment"
  | "brand_taken"
  | "payment_unavailable"
  | Extract<Quote, { ok: false }>["reason"];

/** Расчёт заказа на сервере — единственный источник итоговой суммы. */
export async function priceOrder(input: OrderInput) {
  const bath = await publicBath(input.bathId);
  if (!bath) return { error: "bath_not_found" as const };
  const ids = [...new Set(input.extras.map((e) => e.id))];
  const extras = bath.extras.filter((e) => ids.includes(e.id));
  if (extras.length !== ids.length) return { error: "bad_extra" as const };
  const chosen = input.extras.map((e) => ({ ...extras.find((x) => x.id === e.id)!, qty: e.qty }));
  const wantBrand = (input.brand ?? []).filter((b) => b.qty > 0);
  let brand: { code: string; title: string; price: number; qty: number }[] = [];
  if (wantBrand.length) {
    const avail = await publicBrand(bath.ownerId, { from: input.deliveryAt, to: input.pickupAt });
    for (const w of wantBrand) {
      const a = avail.find((x) => x.code === w.code);
      if (!a) return { error: "bad_extra" as const };
      if ((a.free ?? 0) < w.qty) return { error: "brand_taken" as const };
    }
    brand = wantBrand.map((w) => {
      const a = avail.find((x) => x.code === w.code)!;
      return { code: a.code, title: `★ ${a.title}`, price: a.rent, qty: w.qty };
    });
  }
  const quote = quoteBath(bath.pricing, {
    deliveryAt: input.deliveryAt,
    pickupAt: input.pickupAt,
    selfPickup: input.selfPickup,
    straightKm: input.selfPickup ? null : straightKmFor(bath, input.address),
    extras: [...chosen, ...brand].map((e) => ({ price: e.price, qty: e.qty })),
  });
  return { bath, chosen, brand, quote };
}

/** Заявка на банщика из корзины (прототип «3. Карточка бани», вкладка «Банщик»). Цену пришлёт мастер. */
export interface BatherWish {
  hours: number;
  adults: number;
  kids: number;
}

export interface CartInput extends OrderInput {
  /** Чаны, купели и другие бани того же владельца на те же даты — «Ещё у этого владельца». */
  also: string[];
  bather: BatherWish | null;
  /** Корпоратив: бани и чаны разных владельцев (до 10) в одном оформлении и одной оплате. */
  corp?: boolean;
}

export type PayMethod = "card" | "sbp" | "certificate" | "invoice";

type Priced = Exclude<Awaited<ReturnType<typeof priceOrder>>, { error: unknown }>;
type PricedOk = Priced & { quote: Extract<Quote, { ok: true }> };

function linesFor(priced: PricedOk, bather: BatherWish | null): Prisma.OrderLineCreateWithoutOrderInput[] {
  const { quote, chosen, brand } = priced;
  const lines: Prisma.OrderLineCreateWithoutOrderInput[] = [
    {
      kind: "rent",
      title: quote.rental.mode === "hourly" ? `Аренда, ${quote.rental.units} ч` : `Аренда, ${quote.rental.units} сут.`,
      quantity: 1,
      unitPrice: quote.rental.total,
      total: quote.rental.total,
    },
  ];
  if (quote.delivery) lines.push({ kind: "delivery", title: `Доставка${quote.delivery.night ? " (вне окон)" : ""}, ${quote.delivery.km} км`, quantity: 1, unitPrice: quote.delivery.total, total: quote.delivery.total });
  if (quote.pickup) lines.push({ kind: "pickup", title: `Забор${quote.pickup.night ? " (вне окон)" : ""}, ${quote.pickup.km} км`, quantity: 1, unitPrice: quote.pickup.total, total: quote.pickup.total });
  for (const e of chosen) lines.push({ kind: "extra", title: e.title, quantity: e.qty, unitPrice: e.price, total: e.price * e.qty, meta: { extraId: e.id } });
  for (const b of brand) lines.push({ kind: "branded_extra", title: b.title, quantity: b.qty, unitPrice: b.price, total: b.price * b.qty, meta: { code: b.code } });
  if (bather) lines.push({ kind: "bather", title: `Банщик: ${bather.hours} ч, ${bather.adults} взр.${bather.kids ? `, ${bather.kids} дет.` : ""} — заявка`, quantity: 1, unitPrice: 0, total: 0, meta: { ...bather } });
  return lines;
}

const TUB_TYPES = new Set(["hot_tub", "plunge_pool"]);

/** Корзина целиком: основная баня и «ещё у этого владельца» — проверка и расчёт на сервере. */
export async function priceCart(input: CartInput, clientId?: string): Promise<{ main: PricedOk; also: PricedOk[]; gift: { id: string; kind: string; title: string; amount: number } | null } | { error: CreateError }> {
  const main = await priceOrder(input);
  if ("error" in main) return { error: main.error as CreateError };
  if (!main.quote.ok) return { error: main.quote.reason };
  // Подарок за отзыв у этого владельца: −10 % аренды или веники в подарок (прототип 5.6)
  let gift: { id: string; kind: string; title: string; amount: number } | null = null;
  if (clientId) {
    const g = await giftFor(clientId, main.bath.ownerId);
    if (g?.kind === "discount10") {
      const off = Math.round(main.quote.rental.total / 10);
      gift = { id: g.id, kind: g.kind, title: "Подарок за отзыв: −10 % аренды", amount: off };
      main.quote = { ...main.quote, rental: { ...main.quote.rental, total: main.quote.rental.total - off }, orderTotal: main.quote.orderTotal - off };
    } else if (g?.kind === "brooms") gift = { id: g.id, kind: g.kind, title: "Веники — подарок за отзыв", amount: 0 };
  }
  const also: PricedOk[] = [];
  for (const id of [...new Set(input.also)].filter((x) => x !== input.bathId).slice(0, input.corp ? 9 : 5)) {
    const p = await priceOrder({ ...input, bathId: id, extras: [], brand: [] });
    if ("error" in p) return { error: p.error as CreateError };
    if (p.bath.ownerId !== main.bath.ownerId && !input.corp) return { error: "bath_not_found" };
    if (!p.quote.ok) return { error: p.quote.reason };
    if (p.bath.busy.some((b) => new Date(b.from) < input.pickupAt && new Date(b.to) > input.deliveryAt)) return { error: "dates_taken" };
    // Чан или купель тем же рейсом — скидка владельца на доставку второго предмета (прототип 5.4).
    if (TUB_TYPES.has(p.bath.type) && !input.selfPickup && p.bath.ownerId === main.bath.ownerId) {
      const pct = (await prisma.partnerProfile.findUnique({ where: { userId: p.bath.ownerId }, select: { tubDiscountPct: true } }))?.tubDiscountPct ?? 0;
      also.push({ ...(p as PricedOk), quote: discountDelivery(p.quote, pct) });
      continue;
    }
    also.push(p as PricedOk);
  }
  return { main: main as PricedOk, also, gift };
}

export async function createOrder(clientId: string, input: OrderInput): Promise<{ id: string } | { error: CreateError }> {
  const r = await placeCart(clientId, { ...input, also: [], bather: null }, null);
  return "error" in r ? r : { id: r.ids[0] as string };
}

/**
 * Оформление корзины одной транзакцией: заказы на все бани (общая группа), брони в календаре, чаты,
 * и оплата (если передана). Пересечение дат отклонит сама база.
 */
export async function placeCart(
  clientId: string,
  input: CartInput,
  pay: { method: PayMethod; bonus: number; cert: number; certId: string | null } | null,
  opts: { provider?: PaymentProvider } = {},
): Promise<{ ids: string[]; groupId: string; paymentId: string | null; confirmationUrl: string | null } | { error: CreateError }> {
  if (!checkLeadTime(input.deliveryAt)) return { error: "lead_time" };
  if (!input.selfPickup && !input.address) return { error: "need_address" };
  const cart = await priceCart(input, clientId);
  if ("error" in cart) return cart;
  const all = [cart.main, ...cart.also];
  if (all.some((p) => p.bath.ownerId === clientId)) return { error: "own_bath" };
  if (!input.selfPickup && input.address) for (const p of all) if (!(await inDeliveryZone(p.bath.id, input.address))) return { error: "out_of_zone" };

  const pending = await prisma.order.count({ where: { clientId, status: { in: ["awaiting_payment", "awaiting_confirmation"] } } });
  // Корпоратив сразу отправляет до 10 заявок разным владельцам — лимит ожидающих заявок для него шире
  if (pending + all.length > (input.corp ? MAX_PENDING_PER_CLIENT + 10 : MAX_PENDING_PER_CLIENT)) return { error: "too_many_pending" };

  const total = all.reduce((s, p) => s + p.quote.orderTotal, 0);
  const deposit = all.reduce((s, p) => s + p.quote.deposit, 0);
  if (pay && (pay.bonus < 0 || pay.cert < 0 || pay.bonus + pay.cert > total)) return { error: "bad_payment" };

  const groupId = randomUUID();
  const now = new Date();
  // ЮKassa и песочница: деньги замораживаются на странице оплаты, владелец видит заявку только после этого
  const provider = opts.provider ?? paymentProvider();
  const asyncPay = !!pay && provider.async;
  const startStatus = asyncPay ? ("awaiting_payment" as const) : ("awaiting_confirmation" as const);
  try {
    const res = await prisma.$transaction(async (tx) => {
      let paymentId: string | null = null;
      if (pay) {
        if (pay.bonus > 0) {
          const bal = await tx.bonusTx.aggregate({ where: { userId: clientId }, _sum: { amount: true } });
          if ((bal._sum.amount ?? 0) < pay.bonus) throw new Error("bad_payment");
          await tx.bonusTx.create({ data: { userId: clientId, amount: -pay.bonus, kind: "spend", idempotencyKey: `spend:${groupId}` } });
        }
        if (pay.cert > 0) {
          const { spendCertificate } = await import("./certificates");
          await spendCertificate(tx, clientId, pay.certId, pay.cert, groupId);
        }
        const p = await tx.payment.create({ data: { clientId, method: pay.method, amount: total - pay.bonus - pay.cert, bonusUsed: pay.bonus, certUsed: pay.cert, deposit, provider: provider.name, status: asyncPay ? "pending" : "paid" } });
        paymentId = p.id;
      }
      if (cart.main.brand.length) {
        // Фирменная вещь общая для всех бань владельца: блокируем его склад и проверяем остаток ещё раз.
        await tx.$executeRaw`SELECT id FROM owner_brand_stock WHERE owner_id = ${cart.main.bath.ownerId}::uuid FOR UPDATE`;
        const avail = await publicBrand(cart.main.bath.ownerId, { from: input.deliveryAt, to: input.pickupAt }, tx);
        for (const b of cart.main.brand) if ((avail.find((x) => x.code === b.code)?.free ?? 0) < b.qty) throw new Error("brand_taken");
      }
      const ids: string[] = [];
      for (const [i, p] of all.entries()) {
        const o = await tx.order.create({
          data: {
            clientId,
            bathId: p.bath.id,
            groupId,
            paymentId,
            addressText: input.selfPickup ? `Самовывоз: ${p.bath.baseAddress ?? "стоянка владельца"}` : (input.address as { text: string }).text,
            deliveryAt: input.deliveryAt,
            pickupAt: input.pickupAt,
            selfPickup: input.selfPickup,
            rentTotal: p.quote.rental.total,
            deliveryTotal: p.quote.deliveryTotal,
            extrasTotal: p.quote.extrasTotal,
            orderTotal: p.quote.orderTotal,
            deposit: p.quote.deposit,
            confirmBy: new Date(now.getTime() + (asyncPay ? PAY_WINDOW_MIN * 60_000 : CONFIRM_MS)),
            comment: input.comment || null,
            lines: { create: [...linesFor(p, i === 0 ? input.bather : null), ...(i === 0 && cart.gift ? [{ kind: "extra" as const, title: cart.gift.title, quantity: 1, unitPrice: 0, total: 0, meta: { gift: cart.gift.kind, off: cart.gift.amount } }] : [])] },
            status: startStatus,
            events: { create: { actorId: clientId, type: "created", toStatus: startStatus } },
          },
        });
        if (!input.selfPickup && input.address) {
          await tx.$executeRaw`UPDATE orders SET address_point = ST_SetSRID(ST_MakePoint(${input.address.lng}::float8, ${input.address.lat}::float8), 4326)::geography WHERE id = ${o.id}::uuid`;
        }
        await tx.calendarBlock.create({ data: { bathId: p.bath.id, kind: "service_order", startsAt: input.deliveryAt, endsAt: input.pickupAt, orderId: o.id } });
        await tx.chatThread.create({
          data: {
            orderId: o.id,
            // Владелец входит в чат, когда оплата прошла (до этого заявки для него нет)
            members: { create: asyncPay ? [{ userId: clientId, role: "client" }] : [{ userId: clientId, role: "client" }, { userId: p.bath.ownerId, role: "owner" }] },
            messages: {
              create: {
                text: asyncPay
                  ? `Заявка №${o.number} создана и ждёт оплаты. После оплаты владелец подтвердит её в течение ${DEFAULT_SETTINGS.timers.ownerConfirmMinutes} минут.`
                  : `Заявка №${o.number} создана${paymentId ? ", оплата прошла" : ""}. Владелец подтвердит её в течение ${DEFAULT_SETTINGS.timers.ownerConfirmMinutes} минут.`,
              },
            },
          },
        });
        ids.push(o.id);
        if (i === 0 && cart.gift) {
          const used = await tx.reviewGift.updateMany({ where: { id: cart.gift.id, usedOrderId: null }, data: { usedOrderId: o.id } });
          if (used.count === 0) throw new Error("bad_payment");
        }
      }
      return { ids, paymentId };
    }, { maxWait: 10_000, timeout: 15_000 }); // в пик ждём свободное соединение, а не отвечаем ошибкой
    if (asyncPay && res.paymentId) {
      const confirmationUrl = await startPayment(res.paymentId, groupId, provider).catch(async (e: unknown) => {
        // Провайдер недоступен — сразу снимаем бронь, чтобы даты не висели 15 минут
        console.error("payment start", e);
        await alert("payment_start", e instanceof Error ? e.message : String(e), `группа ${groupId.slice(0, 8)}`);
        await prisma.payment.update({ where: { id: res.paymentId! }, data: { expiresAt: new Date() } });
        await sweepUnpaid();
        throw new Error("payment_unavailable");
      });
      return { ids: res.ids, groupId, paymentId: res.paymentId, confirmationUrl };
    }
    for (const [i, id] of res.ids.entries()) await notifyNewOrder(id, all[i]!.bath);
    return { ids: res.ids, groupId, paymentId: res.paymentId, confirmationUrl: null };
  } catch (e) {
    if (e instanceof Error && e.message.includes("calendar_blocks_no_overlap")) return { error: "dates_taken" };
    if (e instanceof Error && e.message === "brand_taken") return { error: "brand_taken" };
    if (e instanceof Error && e.message === "payment_unavailable") return { error: "payment_unavailable" };
    if (e instanceof Error && (e.message === "bad_payment" || e.message.startsWith("cert_"))) return { error: "bad_payment" };
    throw e;
  }
}

/** Уведомить владельца о новой заявке (после оплаты через ЮKassa). */
export async function notifyNewOrderById(orderId: string) {
  const o = await prisma.order.findUnique({ where: { id: orderId }, select: { bath: { select: { ownerId: true, title: true } } } });
  if (o) await notifyNewOrder(orderId, o.bath);
}

async function notifyNewOrder(orderId: string, bath: { ownerId: string; title: string }) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true, number: true } });
  if (!order) return;
  const owner = await prisma.user.findUnique({ where: { id: bath.ownerId }, select: { phone: true } });
  if (owner && (await wants(bath.ownerId, "new_order", "sms"))) {
    await smsSender()
      .send(owner.phone, `Новая заявка №${order.number} на «${bath.title}». Подтвердите в течение 10 минут в кабинете владельца.`)
      .catch(() => undefined); // сбой SMS не должен ломать бронь; таймер и кабинет остаются
  }
  await notifyUser(bath.ownerId, { title: `Новая заявка №${order.number}`, body: `«${bath.title}» — подтвердите в течение 10 минут`, url: `/owner/orders/${order.id}` }, "new_order");
  // Telegram — дополнительно к SMS; модуль подгружается лениво (он сам зависит от заказов).
  await import("./telegram").then((m) => m.notifyNewOrder(order.id)).catch(() => undefined);
}

/**
 * Истёкшие заявки: владелец не ответил за 10 минут → «сорван», даты освобождаются (ТЗ 10).
 * Штраф и автозамена — этапы 5 и 7. Вызывается при чтении заказов и по расписанию (/api/cron/sweep).
 */
export async function sweepExpired(): Promise<number> {
  const expired = await prisma.order.findMany({
    where: { status: "awaiting_confirmation", confirmBy: { lt: new Date() } },
    select: { id: true, number: true, clientId: true, orderTotal: true, bath: { select: { ownerId: true } } },
    take: 200,
  });
  let n = 0;
  for (const o of expired) {
    const moved = await prisma.order.updateMany({ where: { id: o.id, status: "awaiting_confirmation" }, data: { status: "breached" } });
    if (moved.count === 0) continue;
    n++;
    await prisma.$transaction([
      prisma.calendarBlock.deleteMany({ where: { orderId: o.id } }),
      prisma.orderEvent.create({ data: { orderId: o.id, type: "confirm_timeout", fromStatus: "awaiting_confirmation", toStatus: "breached" } }),
    ]);
    await settleBreach(o.id, o.bath.ownerId, o.orderTotal); // штраф 15 % (ТЗ 4.6)
    await refundOrder(o.id, o.orderTotal);
    const g = await prisma.order.findUnique({ where: { id: o.id }, select: { groupId: true } });
    await settleGroupPayment(g?.groupId ?? null).catch((e: unknown) => console.error("settle payment", e));
    await systemMessage(o.id, "Владелец не подтвердил заявку за 10 минут. Даты освобождены — подберите другую баню.");
    const client = await prisma.user.findUnique({ where: { id: o.clientId }, select: { phone: true } });
    if (client) await smsSender().send(client.phone, `Заявка №${o.number}: владелец не ответил вовремя. Подберите другую баню на сайте.`).catch(() => undefined);
  }
  return n;
}

/** Заказ отменён или сорван — рейсы снимаются, предложения водителей отклоняются. */
export async function cancelTrips(orderId: string, sms = "Рейс отменён: клиент отменил заказ. Он пропал из «Моих рейсов».") {
  const trips = await prisma.trip.findMany({ where: { orderId, status: { in: ["searching", "assigned"] } }, select: { id: true, driverId: true, leg: true } });
  if (trips.length === 0) return;
  await prisma.$transaction([
    prisma.trip.updateMany({ where: { id: { in: trips.map((t) => t.id) } }, data: { status: "cancelled" } }),
    prisma.tripOffer.updateMany({ where: { tripId: { in: trips.map((t) => t.id) }, status: "pending" }, data: { status: "rejected" } }),
  ]);
  const drivers = await prisma.user.findMany({ where: { id: { in: trips.map((t) => t.driverId).filter((x): x is string => !!x) } }, select: { phone: true } });
  for (const d of drivers) await smsSender().send(d.phone, sms).catch(() => undefined);
}

export async function systemMessage(orderId: string, text: string) {
  const thread = await prisma.chatThread.findFirst({ where: { orderId }, select: { id: true } });
  if (thread) await prisma.chatMessage.create({ data: { threadId: thread.id, text } });
}

export type Viewer = { userId: string; as: "client" | "owner" | "driver" };

/** Заказ с проверкой, что пользователь — его клиент, владелец бани или назначенный водитель плеча. */
export async function orderFor(orderId: string, userId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  await sweepExpired();
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      bath: { select: { id: true, title: true, ownerId: true, cleaningFee: true, owner: { select: { phone: true, name: true } } } },
      client: { select: { phone: true, name: true } },
      lines: { orderBy: { kind: "asc" } },
      events: { orderBy: { createdAt: "asc" } },
      trips: { select: { id: true, leg: true, status: true, driverId: true, amount: true, price: true } },
    },
  });
  if (!order) return null;
  const driverLegs = order.trips.filter((t) => t.driverId === userId && (t.status === "assigned" || t.status === "done")).map((t) => t.leg);
  const as: Viewer["as"] | null = order.clientId === userId ? "client" : order.bath.ownerId === userId ? "owner" : driverLegs.length ? "driver" : null;
  if (!as) return null;
  return { order, as, driverLegs };
}

type Loaded = NonNullable<Awaited<ReturnType<typeof orderFor>>>;

/** Данные заказа для экрана. Телефон второй стороны — только за 3 ч до доставки и после подтверждения. */
export function orderView({ order, as }: Loaded) {
  const now = new Date();
  const active = ["confirmed", "in_transit", "at_client", "pickup"].includes(order.status);
  const reveal = active && canRevealPhone(now, order.deliveryAt);
  const otherPhone = as === "client" ? order.bath.owner.phone : order.client.phone;
  const portalLegs = order.trips.filter((t) => t.status === "assigned" || t.status === "done").map((t) => t.leg);
  const schedule = cancellationSchedule(order.deliveryAt, order.orderTotal);
  return {
    id: order.id,
    number: order.number,
    as,
    status: order.status,
    statusText: STATUS_TEXT[order.status],
    bath: { id: order.bath.id, title: order.bath.title },
    addressText: order.addressText,
    selfPickup: order.selfPickup,
    deliveryAt: order.deliveryAt.toISOString(),
    pickupAt: order.pickupAt.toISOString(),
    confirmBy: order.confirmBy.toISOString(),
    comment: order.comment,
    cancelReason: order.cancelReason,
    lines: order.lines.map((l) => ({ title: l.title, qty: l.quantity, total: l.total })),
    totals: { rent: order.rentTotal, delivery: order.deliveryTotal, extras: order.extrasTotal, order: order.orderTotal, deposit: order.deposit },
    cleaningFee: order.bath.cleaningFee ?? 0,
    schedule: { freeUntil: schedule.freeUntil.toISOString(), midUntil: schedule.midUntil.toISOString(), midRetained: schedule.midRetained, lateRetained: schedule.lateRetained },
    counterpart: {
      name: as === "client" ? (order.bath.owner.name ?? "Владелец") : (order.client.name ?? "Клиент"),
      phone: reveal ? otherPhone : maskPhone(otherPhone),
      revealed: reveal,
    },
    events: order.events.map((e) => ({ type: e.type, toStatus: e.toStatus, at: e.createdAt.toISOString() })),
    portalLegs,
    canConfirm: as === "owner" && order.status === "awaiting_confirmation",
    canCancel: as === "client" && ["awaiting_confirmation", "confirmed"].includes(order.status) && order.deliveryAt > now,
  };
}

export type OrderView = ReturnType<typeof orderView>;

export type ActionError = "not_found" | "wrong_status" | "too_late";

export async function move(orderId: string, from: OrderStatus[], to: OrderStatus, actorId: string, data: Prisma.OrderUpdateManyMutationInput = {}, eventData: Record<string, unknown> = {}) {
  for (const f of from) assertTransition(f, to);
  const moved = await prisma.order.updateMany({ where: { id: orderId, status: { in: from } }, data: { status: to, version: { increment: 1 }, ...data } });
  if (moved.count === 0) return false;
  await prisma.orderEvent.create({ data: { orderId, actorId, type: to, toStatus: to, data: eventData as Prisma.InputJsonValue } });
  // Все заявки группы решены — списать по подтверждённым, остальное разморозить (ЮKassa; в режиме test ничего не делает)
  if (to === "confirmed" || to === "cancelled" || to === "breached") {
    const g = await prisma.order.findUnique({ where: { id: orderId }, select: { groupId: true } });
    await settleGroupPayment(g?.groupId ?? null).catch((e: unknown) => alert("payment_capture", e instanceof Error ? e.message : String(e), `заказ ${orderId.slice(0, 8)}`));
  }
  // Банщик к заказу: заявка открывается после подтверждения бани и закрывается при отмене или срыве.
  if (to === "confirmed" || to === "cancelled" || to === "breached") {
    const m = await import("./bathers");
    await (to === "confirmed" ? m.openRequestForOrder(orderId) : m.cancelRequestForOrder(orderId)).catch((e: unknown) => console.error("bather request", e));
  }
  return true;
}

export async function confirmOrder(orderId: string, ownerId: string): Promise<true | ActionError> {
  const l = await orderFor(orderId, ownerId);
  if (!l || l.as !== "owner") return "not_found";
  if (l.order.status !== "awaiting_confirmation") return "wrong_status";
  if (l.order.confirmBy < new Date()) return "too_late";
  if (!(await move(orderId, ["awaiting_confirmation"], "confirmed", ownerId))) return "wrong_status";
  await systemMessage(orderId, "Владелец подтвердил заявку. Телефоны откроются за 3 часа до доставки.");
  if (await wants(l.order.clientId, "order_status", "sms")) await smsSender().send(l.order.client.phone, `Заявка №${l.order.number} на «${l.order.bath.title}» подтверждена.`).catch(() => undefined);
  await notifyUser(l.order.clientId, { title: `Заявка №${l.order.number} подтверждена`, body: `«${l.order.bath.title}» — ждите баню в назначенное время`, url: `/account/orders/${orderId}` }, "order_status");
  return true;
}

export async function rejectOrder(orderId: string, ownerId: string, reason: string): Promise<true | ActionError> {
  const l = await orderFor(orderId, ownerId);
  if (!l || l.as !== "owner") return "not_found";
  if (!(await move(orderId, ["awaiting_confirmation"], "cancelled", ownerId, { cancelReason: reason }, { by: "owner" }))) return "wrong_status";
  await prisma.calendarBlock.deleteMany({ where: { orderId } });
  await refundOrder(orderId, l.order.orderTotal);
  await systemMessage(orderId, `Владелец отклонил заявку: ${reason}`);
  if (await wants(l.order.clientId, "order_status", "sms")) await smsSender().send(l.order.client.phone, `Заявка №${l.order.number} отклонена владельцем. Подберите другую баню на сайте.`).catch(() => undefined);
  await notifyUser(l.order.clientId, { title: `Заявка №${l.order.number} отклонена`, body: "Подберите другую баню на те же даты", url: "/" }, "order_status");
  return true;
}

/** Отмена клиентом по единой шкале (ТЗ 4.5). Деньги — на этапе 5; здесь фиксируем полосу и сумму удержания. */
export async function cancelOrder(orderId: string, clientId: string, reason: string): Promise<{ band: string; retained: number } | ActionError> {
  const l = await orderFor(orderId, clientId);
  if (!l || l.as !== "client") return "not_found";
  const now = new Date();
  if (l.order.deliveryAt <= now) return "too_late";
  // До подтверждения отмена всегда бесплатна: владелец ещё ничего не готовил.
  const { band } = l.order.status === "awaiting_confirmation" ? { band: "free" as const } : cancellationBand(l.order.deliveryAt, now);
  const rate = band === "free" ? 0 : band === "mid" ? DEFAULT_SETTINGS.cancellation.midRetainBp : DEFAULT_SETTINGS.cancellation.lateRetainBp;
  const retained = Math.floor((l.order.orderTotal * rate + 5_000) / 10_000);
  if (!(await move(orderId, ["awaiting_confirmation", "confirmed"], "cancelled", clientId, { cancelReason: reason || null }, { by: "client", band, retained }))) return "wrong_status";
  await prisma.calendarBlock.deleteMany({ where: { orderId } });
  await cancelTrips(orderId);
  if (retained > 0) await settleCancellation(orderId, l.order.bath.ownerId, retained);
  await refundOrder(orderId, l.order.orderTotal - retained);
  await systemMessage(orderId, `Клиент отменил заказ${band === "free" ? " без удержания" : `, удержание ${formatRub(retained)}`}.`);
  return { band, retained };
}

/** Сообщения чата заказа. До открытия телефонов контакты в тексте скрываются. */
export async function postMessage(orderId: string, userId: string, text: string) {
  const l = await orderFor(orderId, userId);
  if (!l) return null;
  const thread = await prisma.chatThread.findFirst({ where: { orderId, members: { some: { userId } } }, select: { id: true } });
  if (!thread) return null;
  const active = ["confirmed", "in_transit", "at_client", "pickup"].includes(l.order.status);
  const open = active && canRevealPhone(new Date(), l.order.deliveryAt);
  const filtered = open ? { text, filtered: false } : filterContacts(text);
  const msg = await prisma.chatMessage.create({ data: { threadId: thread.id, authorId: userId, text: filtered.text || CHAT_PLACEHOLDER, filtered: filtered.filtered } });
  // Текст сообщения в уведомление не кладём — только факт и ссылку.
  const to = l.as === "client" ? l.order.bath.ownerId : l.order.clientId;
  await notifyUser(to, { title: `Новое сообщение по заказу №${l.order.number}`, body: `«${l.order.bath.title}»`, url: l.as === "client" ? `/owner/orders/${orderId}` : `/account/orders/${orderId}` }, "chat");
  return { id: msg.id, filtered: filtered.filtered };
}

export async function listMessages(orderId: string, userId: string) {
  const l = await orderFor(orderId, userId);
  if (!l) return null;
  const thread = await prisma.chatThread.findFirst({ where: { orderId, members: { some: { userId } } }, select: { id: true } });
  if (!thread) return [];
  const rows = await prisma.chatMessage.findMany({ where: { threadId: thread.id }, orderBy: { createdAt: "asc" }, take: 500 });
  return rows.map((m) => ({
    id: m.id,
    text: m.text,
    mine: m.authorId === userId,
    system: m.authorId === null,
    filtered: m.filtered,
    at: m.createdAt.toISOString(),
  }));
}

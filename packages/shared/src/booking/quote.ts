/**
 * Итоговая цена бани для конкретного адреса и времени (ТЗ 5.2):
 * аренда по ступеням (сутки 1 / 2 / 3+ или часы) + доставка и забор по тарифу владельца
 * (бесплатные км, цена км, ночная надбавка вне окон) + допы. Залог — отдельно.
 *
 * Расстояние по дорогам даёт адаптер карт. Пока ключа Яндекс Маршрутизации нет,
 * берём расстояние по прямой × дорожный коэффициент (ROAD_FACTOR).
 */
import type { Kopecks } from "../money/money";
import { quoteDaily, quoteHourly, HOURLY_MAX_HOURS, rentalHours, type DailyPrices, type HourlyPricing, type RentalQuote } from "../pricing/rental";
import { quoteLeg, type LegQuote } from "../pricing/delivery";
import { inWindow, type DeliveryWindow } from "../baths/windows";

export const ROAD_FACTOR = 1.3;
export const MAX_RENTAL_DAYS = 30;
export const MIN_LEAD_HOURS = 3;
/** Москва: UTC+3 круглый год. Другие часовые пояса — по полю бани timezone (позже). */
export const MSK_OFFSET_MIN = 180;

export interface BathPricing {
  prices: DailyPrices;
  hourly: HourlyPricing | null;
  deposit: Kopecks;
  tariff: { baseFee: Kopecks; freeKm: number; pricePerKm: Kopecks; nightSurcharge: Kopecks };
  windows: DeliveryWindow[];
  selfPickup: boolean;
}

export interface QuoteInput {
  deliveryAt: Date;
  pickupAt: Date;
  selfPickup: boolean;
  /** Расстояние от стоянки до адреса по прямой, км (null при самовывозе). */
  straightKm: number | null;
  extras?: { price: Kopecks; qty: number }[];
}

export type QuoteFailure = "invalid_period" | "too_long" | "too_short" | "self_pickup_unavailable" | "outside_windows";

export interface LegInfo extends LegQuote {
  at: Date;
}

export type Quote =
  | {
      ok: true;
      rental: RentalQuote;
      delivery: LegInfo | null;
      pickup: LegInfo | null;
      deliveryTotal: Kopecks;
      extrasTotal: Kopecks;
      orderTotal: Kopecks;
      deposit: Kopecks;
    }
  | { ok: false; reason: QuoteFailure };

/** День недели (1 = пн … 7 = вс) и минута суток по местному времени. */
export function localParts(at: Date, offsetMin = MSK_OFFSET_MIN): { weekday: number; minute: number } {
  const local = new Date(at.getTime() + offsetMin * 60_000);
  const wd = local.getUTCDay();
  return { weekday: wd === 0 ? 7 : wd, minute: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

function leg(p: BathPricing, roadKm: number, at: Date, kind: "delivery" | "pickup"): LegInfo | "outside" {
  const { weekday, minute } = localParts(at);
  const inside = p.windows.length === 0 || inWindow(p.windows, weekday, minute, kind);
  if (!inside && p.tariff.nightSurcharge <= 0) return "outside";
  // Ночная надбавка определяется окнами бани, а не часами суток.
  const base = quoteLeg({ ...p.tariff, nightSurcharge: 0, nightFromMinute: 0, nightToMinute: 0 }, roadKm, minute);
  const night = !inside;
  return { ...base, night, total: base.total + (night ? p.tariff.nightSurcharge : 0), at };
}

export function quoteBath(p: BathPricing, input: QuoteInput): Quote {
  const { deliveryAt, pickupAt } = input;
  const ms = pickupAt.getTime() - deliveryAt.getTime();
  if (!Number.isFinite(ms) || ms <= 0) return { ok: false, reason: "invalid_period" };
  if (ms > MAX_RENTAL_DAYS * 86_400_000) return { ok: false, reason: "too_long" };

  let rental: RentalQuote;
  const hours = rentalHours(deliveryAt, pickupAt);
  if (hours <= HOURLY_MAX_HOURS && p.hourly) {
    if (hours < p.hourly.minHours) return { ok: false, reason: "too_short" };
    rental = quoteHourly(p.prices, p.hourly, hours);
  } else {
    rental = quoteDaily(p.prices, deliveryAt, pickupAt);
  }

  let delivery: LegInfo | null = null;
  let pickup: LegInfo | null = null;
  if (input.selfPickup) {
    if (!p.selfPickup) return { ok: false, reason: "self_pickup_unavailable" };
  } else {
    const roadKm = Math.max(0, (input.straightKm ?? 0) * ROAD_FACTOR);
    const d = leg(p, roadKm, deliveryAt, "delivery");
    const u = leg(p, roadKm, pickupAt, "pickup");
    if (d === "outside" || u === "outside") return { ok: false, reason: "outside_windows" };
    delivery = d;
    pickup = u;
  }

  const deliveryTotal = (delivery?.total ?? 0) + (pickup?.total ?? 0);
  const extrasTotal = (input.extras ?? []).reduce((s, e) => s + e.price * e.qty, 0);
  return {
    ok: true,
    rental,
    delivery,
    pickup,
    deliveryTotal,
    extrasTotal,
    orderTotal: rental.total + deliveryTotal + extrasTotal,
    deposit: p.deposit,
  };
}

export const QUOTE_FAILURE_TEXT: Record<QuoteFailure, string> = {
  invalid_period: "Время забора должно быть позже доставки",
  too_long: `Аренда — не дольше ${MAX_RENTAL_DAYS} суток`,
  too_short: "Меньше минимального заказа",
  self_pickup_unavailable: "Самовывоз недоступен",
  outside_windows: "Владелец не возит в это время",
};

/**
 * Чан или купель тем же рейсом, что и баня (прототип 5.4 «Доставки и маршруты»):
 * владелец даёт скидку на доставку второго предмета — 0, 25, 50 или 100 %.
 */
export function discountDelivery(q: Extract<Quote, { ok: true }>, pct: number): Extract<Quote, { ok: true }> {
  const p = Math.min(100, Math.max(0, Math.round(pct)));
  if (p === 0) return q;
  const k = (v: Kopecks) => Math.round((v * (100 - p)) / 100);
  const delivery = q.delivery ? { ...q.delivery, total: k(q.delivery.total) } : null;
  const pickup = q.pickup ? { ...q.pickup, total: k(q.pickup.total) } : null;
  const deliveryTotal = (delivery?.total ?? 0) + (pickup?.total ?? 0);
  return { ...q, delivery, pickup, deliveryTotal, orderTotal: q.rental.total + deliveryTotal + q.extrasTotal };
}

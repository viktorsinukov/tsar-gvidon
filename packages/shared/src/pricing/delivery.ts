/**
 * Стоимость доставки по тарифу владельца (ТЗ 5.2, 6.3).
 * Считается отдельно для доставки и для забора («плечи»).
 * Плечо = базовая цена + (км по дорогам − бесплатные км) × цена км + ночная надбавка.
 * Километры по дорогам приходят из адаптера карт (Яндекс Маршрутизация), округляются вверх.
 */
import { assertNonNegative, MoneyError, type Kopecks } from "../money/money";

export interface DeliveryTariff {
  baseFee: Kopecks;
  freeKm: number;
  pricePerKm: Kopecks;
  nightSurcharge: Kopecks;
  /** Ночное время в минутах от полуночи, по местному времени бани. */
  nightFromMinute: number;
  nightToMinute: number;
}

export const DEFAULT_NIGHT = { nightFromMinute: 22 * 60, nightToMinute: 8 * 60 } as const;

export function validateDeliveryTariff(t: DeliveryTariff): void {
  assertNonNegative(t.baseFee, "baseFee");
  assertNonNegative(t.pricePerKm, "pricePerKm");
  assertNonNegative(t.nightSurcharge, "nightSurcharge");
  if (!Number.isFinite(t.freeKm) || t.freeKm < 0) throw new MoneyError("freeKm must be >= 0");
  for (const m of [t.nightFromMinute, t.nightToMinute]) {
    if (!Number.isInteger(m) || m < 0 || m >= 1440) throw new MoneyError("night bounds must be minutes 0..1439");
  }
}

/** Попадает ли минута суток в ночной интервал (интервал может переходить через полночь). */
export function isNight(minuteOfDay: number, t: Pick<DeliveryTariff, "nightFromMinute" | "nightToMinute">): boolean {
  const { nightFromMinute: from, nightToMinute: to } = t;
  if (from === to) return false;
  return from < to ? minuteOfDay >= from && minuteOfDay < to : minuteOfDay >= from || minuteOfDay < to;
}

export interface LegQuote {
  km: number;
  chargedKm: number;
  night: boolean;
  total: Kopecks;
}

export function quoteLeg(t: DeliveryTariff, roadKm: number, localMinuteOfDay: number): LegQuote {
  validateDeliveryTariff(t);
  if (!Number.isFinite(roadKm) || roadKm < 0) throw new MoneyError("roadKm must be >= 0");
  const km = Math.ceil(roadKm);
  const chargedKm = Math.max(0, km - Math.floor(t.freeKm));
  const night = isNight(localMinuteOfDay, t);
  const total = t.baseFee + chargedKm * t.pricePerKm + (night ? t.nightSurcharge : 0);
  return { km, chargedKm, night, total };
}

export interface DeliveryQuote {
  selfPickup: boolean;
  delivery: LegQuote | null;
  pickup: LegQuote | null;
  total: Kopecks;
}

export function quoteDelivery(
  t: DeliveryTariff,
  input: { selfPickup: true } | { selfPickup: false; roadKm: number; deliveryMinute: number; pickupMinute: number },
): DeliveryQuote {
  if (input.selfPickup) return { selfPickup: true, delivery: null, pickup: null, total: 0 };
  const delivery = quoteLeg(t, input.roadKm, input.deliveryMinute);
  const pickup = quoteLeg(t, input.roadKm, input.pickupMinute);
  return { selfPickup: false, delivery, pickup, total: delivery.total + pickup.total };
}

/**
 * Отмена заказа клиентом — единое правило (ТЗ 4.5), владелец его не меняет.
 *   больше 12 ч до доставки — удержания нет;
 *   от 3 до 12 ч (включительно) — 15 % заказа, пополам владельцу и платформе;
 *   меньше 3 ч — 30 % заказа, пополам.
 * Залог не входит в сумму заказа и при отмене всегда возвращается полностью.
 * Возврат идёт туда, откуда платили (карта / сертификат / бонусы), пропорционально.
 */
import { allocate, assertNonNegative, MoneyError, percentOf, type Kopecks } from "../money/money";
import { DEFAULT_SETTINGS, type PlatformSettings } from "../settings";

const HOUR_MS = 3_600_000;

export type CancellationBand = "free" | "mid" | "late";

export interface PaymentSplit {
  card: Kopecks;
  certificate: Kopecks;
  bonus: Kopecks;
}

export interface CancellationResult {
  band: CancellationBand;
  hoursBeforeDelivery: number;
  orderTotal: Kopecks;
  retained: Kopecks;
  ownerShare: Kopecks;
  platformShare: Kopecks;
  refund: Kopecks;
  refundBySource: PaymentSplit;
}

export function cancellationBand(
  deliveryAt: Date,
  cancelAt: Date,
  s: PlatformSettings["cancellation"] = DEFAULT_SETTINGS.cancellation,
): { band: CancellationBand; hours: number } {
  const hours = (deliveryAt.getTime() - cancelAt.getTime()) / HOUR_MS;
  if (!Number.isFinite(hours)) throw new MoneyError("invalid dates");
  if (hours > s.freeBeforeHours) return { band: "free", hours };
  if (hours >= s.lateBeforeHours) return { band: "mid", hours };
  return { band: "late", hours };
}

export function computeCancellation(
  paid: PaymentSplit,
  deliveryAt: Date,
  cancelAt: Date,
  settings: PlatformSettings["cancellation"] = DEFAULT_SETTINGS.cancellation,
): CancellationResult {
  assertNonNegative(paid.card, "card");
  assertNonNegative(paid.certificate, "certificate");
  assertNonNegative(paid.bonus, "bonus");
  const orderTotal = paid.card + paid.certificate + paid.bonus;
  const { band, hours } = cancellationBand(deliveryAt, cancelAt, settings);
  const rateBp = band === "free" ? 0 : band === "mid" ? settings.midRetainBp : settings.lateRetainBp;
  const retained = percentOf(orderTotal, rateBp);
  const ownerShare = percentOf(retained, settings.ownerShareOfRetainBp);
  const platformShare = retained - ownerShare;
  const refund = orderTotal - retained;
  const [card, certificate, bonus] = allocate(refund, [paid.card, paid.certificate, paid.bonus]) as [number, number, number];
  return {
    band,
    hoursBeforeDelivery: hours,
    orderTotal,
    retained,
    ownerShare,
    platformShare,
    refund,
    refundBySource: { card, certificate, bonus },
  };
}

/** Даты границ шкалы — клиент видит их в заказе и при оформлении (ТЗ 4.5, 5.4). */
export function cancellationSchedule(
  deliveryAt: Date,
  orderTotal: Kopecks,
  s: PlatformSettings["cancellation"] = DEFAULT_SETTINGS.cancellation,
): { freeUntil: Date; midUntil: Date; midRetained: Kopecks; lateRetained: Kopecks } {
  assertNonNegative(orderTotal);
  return {
    freeUntil: new Date(deliveryAt.getTime() - s.freeBeforeHours * HOUR_MS),
    midUntil: new Date(deliveryAt.getTime() - s.lateBeforeHours * HOUR_MS),
    midRetained: percentOf(orderTotal, s.midRetainBp),
    lateRetained: percentOf(orderTotal, s.lateRetainBp),
  };
}

/**
 * Комиссии и выплаты (ТЗ 4.1, 4.2, 4.7).
 */
import { assertKopecks, assertNonNegative, percentOf, type Kopecks } from "../money/money";
import { DEFAULT_SETTINGS, type OwnerTariff, type PlatformSettings } from "../settings";

/** Комиссия владельца — со всей его суммы (аренда + допы). */
export function ownerCommission(ownerGross: Kopecks, tariff: OwnerTariff, s: PlatformSettings = DEFAULT_SETTINGS): Kopecks {
  return percentOf(ownerGross, s.tariffs[tariff].commissionBp);
}

/** Комиссия с доставки, которую везёт сам владелец: 10 %, как с водителя портала (решение Виктора 11.12.2026). */
export function ownerDeliveryCommission(delivery: Kopecks, s: PlatformSettings = DEFAULT_SETTINGS): Kopecks {
  assertNonNegative(delivery);
  return percentOf(delivery, s.deliveryCommissionBp);
}

/** Сколько владелец получит с заказа: аренда + допы + его доставка − комиссия тарифа − комиссия с доставки. */
export function ownerNetForOrder(o: { rent: Kopecks; extras: Kopecks; delivery: Kopecks }, tariff: OwnerTariff, s: PlatformSettings = DEFAULT_SETTINGS): Kopecks {
  return o.rent + o.extras + o.delivery - ownerCommission(o.rent + o.extras, tariff, s) - ownerDeliveryCommission(o.delivery, s);
}

/** Сколько видит водитель в ленте: сумма рейса за вычетом комиссии (1 350 → 1 215 ₽). */
export function driverNet(legAmount: Kopecks, s: PlatformSettings = DEFAULT_SETTINGS): Kopecks {
  assertNonNegative(legAmount);
  return legAmount - percentOf(legAmount, s.driverCommissionBp);
}

/** Сколько получит банщик со своей цены. */
export function batherNet(price: Kopecks, s: PlatformSettings = DEFAULT_SETTINGS): Kopecks {
  assertNonNegative(price);
  return price - percentOf(price, s.batherCommissionBp);
}

/** Минимальная цена для банщика, чтобы «на руки» получить не меньше target. */
export function batherPriceForNet(target: Kopecks, s: PlatformSettings = DEFAULT_SETTINGS): Kopecks {
  assertNonNegative(target);
  let price = Math.ceil((target * 10_000) / (10_000 - s.batherCommissionBp));
  while (batherNet(price, s) < target) price += 1;
  while (price > 0 && batherNet(price - 1, s) >= target) price -= 1;
  return price;
}

export type LedgerKind =
  | "rent"
  | "extras"
  | "delivery_leg"
  | "steam"
  | "tip"
  | "referral"
  | "surcharge"
  | "cancel_share"
  | "penalty"
  | "commission"
  | "subscription"
  | "driver_counter_price";

/** Знак проводки в выплате получателю: что прибавляем, что вычитаем. */
export const LEDGER_SIGN: Record<LedgerKind, 1 | -1> = {
  rent: 1,
  extras: 1,
  delivery_leg: 1,
  steam: 1,
  tip: 1,
  referral: 1,
  surcharge: 1,
  cancel_share: 1,
  penalty: -1,
  commission: -1,
  subscription: -1,
  driver_counter_price: -1,
};

export interface LedgerEntry {
  kind: LedgerKind;
  /** Всегда неотрицательная величина; знак задаёт вид. */
  amount: Kopecks;
}

export interface PayoutSummary {
  accrued: Kopecks;
  withheld: Kopecks;
  total: Kopecks;
  byKind: Partial<Record<LedgerKind, Kopecks>>;
}

/** «Начислено / удержано / итого» для экрана выплат любой роли (ТЗ 4.7). */
export function summarizePayout(entries: readonly LedgerEntry[]): PayoutSummary {
  let accrued = 0;
  let withheld = 0;
  const byKind: Partial<Record<LedgerKind, Kopecks>> = {};
  for (const e of entries) {
    assertNonNegative(e.amount, e.kind);
    byKind[e.kind] = (byKind[e.kind] ?? 0) + e.amount;
    if (LEDGER_SIGN[e.kind] === 1) accrued += e.amount;
    else withheld += e.amount;
  }
  const total = accrued - withheld;
  assertKopecks(total, "total");
  return { accrued, withheld, total, byKind };
}

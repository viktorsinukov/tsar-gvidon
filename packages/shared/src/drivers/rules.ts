/**
 * Водители (ТЗ 7): подходит ли транспорт под баню и сколько водитель получит за рейс.
 */
import { percentOf, type Kopecks } from "../money/money";
import { DEFAULT_SETTINGS, type PlatformSettings } from "../settings";
import type { LedgerDraft } from "../money/settlement";

export interface VehicleLike {
  kind: "car" | "trailer";
  towbar: boolean;
  maxTrailerKg: number | null;
  verified: boolean;
}

/**
 * Фильтр «Подходят моей машине»: нужна проверенная машина с фаркопом,
 * и её допустимая масса прицепа не меньше массы бани с прицепом (если владелец её указал).
 */
export function vehicleFits(bathWeightKg: number | null, vehicles: readonly VehicleLike[]): boolean {
  return vehicles.some((v) => v.verified && v.kind === "car" && v.towbar && (bathWeightKg === null || (v.maxTrailerKg ?? 0) >= bathWeightKg));
}

/** Начисления водителю за рейс: согласованная цена минус комиссия 10 %. */
export function driverSettlement(tripKey: string, price: Kopecks, s: PlatformSettings = DEFAULT_SETTINGS): LedgerDraft[] {
  const commission = percentOf(price, s.driverCommissionBp);
  return [
    { kind: "delivery_leg", amount: price, key: `${tripKey}:driver` },
    ...(commission > 0 ? [{ kind: "commission" as const, amount: commission, key: `${tripKey}:driver_commission` }] : []),
  ];
}

/** Встречная цена выше оплаченной клиентом — разница удерживается из выплаты владельцу (ТЗ 4.2). */
export function counterPriceDiff(tripKey: string, amount: Kopecks, price: Kopecks): LedgerDraft | null {
  return price > amount ? { kind: "driver_counter_price", amount: price - amount, key: `${tripKey}:counter` } : null;
}

/** Ссылка «В навигатор» (Яндекс Карты, маршрут на машине). */
export function navigatorUrl(from: { lat: number; lng: number }, to: { lat: number; lng: number }): string {
  return `https://yandex.ru/maps/?rtext=${from.lat},${from.lng}~${to.lat},${to.lng}&rtt=auto`;
}

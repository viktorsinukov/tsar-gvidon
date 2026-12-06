/**
 * Срывы (ТЗ 4.6, 10): замена бани клиенту, жалоба «не привезли», отказ водителя от рейса.
 */
import { MIN_LEAD_HOURS } from "../booking/quote";
import type { LedgerDraft } from "../money/settlement";
import { DEFAULT_SETTINGS, type PlatformSettings } from "../settings";

const HOUR = 3_600_000;

/** Клиент может заявить «баню не привезли» через час после времени доставки, пока акт выдачи не подписан. */
export const NO_DELIVERY_GRACE_MIN = 60;
/** Водитель отказывается от рейса бесплатно не позже чем за сутки. */
export const DRIVER_FREE_WITHDRAW_HOURS = 24;

export function canReportNoDelivery(status: string, deliveryAt: Date, now: Date): boolean {
  return ["confirmed", "in_transit"].includes(status) && now.getTime() >= deliveryAt.getTime() + NO_DELIVERY_GRACE_MIN * 60_000;
}

/**
 * Даты для замены: исходные, если до доставки ещё не меньше 3 часов;
 * иначе ближайший целый час через 3 часа, длительность сохраняется.
 */
export function replacementWindow(deliveryAt: Date, pickupAt: Date, now: Date): { deliveryAt: Date; pickupAt: Date; shifted: boolean } {
  const earliest = now.getTime() + MIN_LEAD_HOURS * HOUR;
  if (deliveryAt.getTime() >= earliest) return { deliveryAt, pickupAt, shifted: false };
  const start = Math.ceil(earliest / HOUR) * HOUR;
  return { deliveryAt: new Date(start), pickupAt: new Date(start + (pickupAt.getTime() - deliveryAt.getTime())), shifted: true };
}

export interface DriverWithdrawOutcome {
  penalty: number;
  noShowCount: number;
  block: boolean;
}

/** Отказ водителя от взятого рейса: позже чем за сутки — штраф и счётчик срывов, после второго — блокировка. */
export function driverWithdrawOutcome(tripAt: Date, now: Date, noShowCount: number, s: PlatformSettings = DEFAULT_SETTINGS): DriverWithdrawOutcome {
  if (tripAt.getTime() - now.getTime() >= DRIVER_FREE_WITHDRAW_HOURS * HOUR) return { penalty: 0, noShowCount, block: false };
  const n = noShowCount + 1;
  return { penalty: s.penalties.driverNoShow, noShowCount: n, block: n >= s.penalties.driverBlockAfterNoShows };
}

/** Проводка штрафа водителю за срыв рейса. */
export function driverPenalty(key: string, amount: number): LedgerDraft {
  return { kind: "penalty", amount, key };
}

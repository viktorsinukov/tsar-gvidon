/**
 * Начисления по заказу и периоды выплат (ТЗ 4.1, 4.5–4.7).
 * Платформа — агент владельца: принимает оплату клиента и раз в 14 дней перечисляет
 * владельцу его часть за вычетом комиссии, абонплат, штрафов; плюс доля удержаний при отменах и рефералы.
 */
import { percentOf, type Kopecks } from "./money";
import { ownerDeliveryCommission, type LedgerKind } from "../orders/commission";
import { DEFAULT_SETTINGS, type OwnerTariff, type PlatformSettings } from "../settings";

export interface LedgerDraft {
  kind: LedgerKind;
  amount: Kopecks;
  key: string;
}

/** Начисления владельцу по завершённому заказу. Комиссия тарифа — с аренды и допов (ТЗ 4.1); с доставки, которую вёз сам, — комиссия с доставки. */
export function ownerSettlement(
  o: { id: string; rent: Kopecks; extras: Kopecks; delivery: Kopecks; ownerDelivers: boolean },
  tariff: OwnerTariff,
  s: PlatformSettings = DEFAULT_SETTINGS,
): LedgerDraft[] {
  const out: LedgerDraft[] = [{ kind: "rent", amount: o.rent, key: `order:${o.id}:rent` }];
  if (o.extras > 0) out.push({ kind: "extras", amount: o.extras, key: `order:${o.id}:extras` });
  // Если везёт сам владелец — ему уходит и доставка (ТЗ 4.2).
  if (o.ownerDelivers && o.delivery > 0) out.push({ kind: "delivery_leg", amount: o.delivery, key: `order:${o.id}:delivery` });
  const commission = percentOf(o.rent + o.extras, s.tariffs[tariff].commissionBp);
  if (commission > 0) out.push({ kind: "commission", amount: commission, key: `order:${o.id}:commission` });
  // С доставки, которую вёз сам владелец, — комиссия с доставки (с водителя портала она берётся в его расчёте)
  const deliveryCommission = o.ownerDelivers ? ownerDeliveryCommission(o.delivery, s) : 0;
  if (deliveryCommission > 0) out.push({ kind: "commission", amount: deliveryCommission, key: `order:${o.id}:delivery_commission` });
  return out;
}

/** Доля владельца в удержании при отмене клиентом (половина удержания). */
export function cancelShare(orderId: string, retained: Kopecks, s: PlatformSettings = DEFAULT_SETTINGS): LedgerDraft | null {
  const share = percentOf(retained, s.cancellation.ownerShareOfRetainBp);
  return share > 0 ? { kind: "cancel_share", amount: share, key: `order:${orderId}:cancel_share` } : null;
}

/** Штраф владельцу за срыв — 15 % суммы заказа (ТЗ 4.6). */
export function breachPenalty(orderId: string, orderTotal: Kopecks, s: PlatformSettings = DEFAULT_SETTINGS): LedgerDraft {
  return { kind: "penalty", amount: percentOf(orderTotal, s.penalties.ownerBreachBp), key: `order:${orderId}:penalty` };
}

/** Периоды выплат по 14 дней, отсчёт от понедельника 5 января 2026 (00:00 МСК). */
const ANCHOR = Date.UTC(2026, 0, 4, 21, 0, 0);
const PERIOD_MS = 14 * 86_400_000;

export interface PayoutPeriod {
  index: number;
  start: Date;
  end: Date; // не включительно
}

export function periodByIndex(index: number): PayoutPeriod {
  return { index, start: new Date(ANCHOR + index * PERIOD_MS), end: new Date(ANCHOR + (index + 1) * PERIOD_MS) };
}

export function periodOf(at: Date): PayoutPeriod {
  return periodByIndex(Math.floor((at.getTime() - ANCHOR) / PERIOD_MS));
}

/** Последний полностью закончившийся период — по нему формируется реестр. */
export function lastClosedPeriod(now: Date): PayoutPeriod {
  return periodByIndex(periodOf(now).index - 1);
}

/** Месяц абонплаты «YYYY-MM» по Москве. */
export function billingMonth(at: Date): string {
  return new Date(at.getTime() + 3 * 3_600_000).toISOString().slice(0, 7);
}

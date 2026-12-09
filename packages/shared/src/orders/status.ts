/**
 * Жизненный цикл заказа (ТЗ 3). Переходы проверяются на сервере:
 * никакая кнопка не может перевести заказ в недопустимый статус.
 */

export const ORDER_STATUSES = [
  "awaiting_payment",
  "awaiting_confirmation",
  "confirmed",
  "in_transit",
  "at_client",
  "pickup",
  "returned",
  "completed",
  "cancelled",
  "breached",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Названия статусов для людей — одни и те же на сайте, в админке и в CRM. */
export const ORDER_STATUS_TEXT: Record<OrderStatus, string> = {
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

const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  // ЮKassa: оплата прошла (деньги заморожены) → заявка уходит владельцу; не оплатил вовремя → отмена
  awaiting_payment: ["awaiting_confirmation", "cancelled"],
  awaiting_confirmation: ["confirmed", "cancelled", "breached"],
  confirmed: ["in_transit", "at_client", "cancelled", "breached"],
  in_transit: ["at_client", "breached"],
  at_client: ["pickup", "returned"],
  pickup: ["returned"],
  returned: ["completed"],
  completed: [],
  cancelled: [],
  breached: ["confirmed", "cancelled"],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export class TransitionError extends Error {
  override name = "TransitionError";
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) throw new TransitionError(`order cannot move from ${from} to ${to}`);
}

export function nextStatuses(from: OrderStatus): readonly OrderStatus[] {
  return TRANSITIONS[from];
}

export const FINAL_STATUSES: readonly OrderStatus[] = ["completed", "cancelled"];

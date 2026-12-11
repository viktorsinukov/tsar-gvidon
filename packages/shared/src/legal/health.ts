/**
 * Анкета здоровья гостей — специальная категория ПДн (152-ФЗ, ст. 10).
 * Кто и когда может её видеть. Хранение и журнал — apps/web/src/server/bathers.ts.
 */

/** Сколько анкета доступна мастеру после начала парения; потом удаляется. */
export const HEALTH_VIEW_AFTER_MS = 24 * 3_600_000;

export interface HealthAccessInput {
  /** Статус заявки на банщика */
  requestStatus: "open" | "accepted" | "done" | "closed" | "cancelled" | string;
  /** Начало парения */
  at: Date;
  /** Предложение именно этого мастера принято клиентом */
  viewerIsChosenBather: boolean;
}

/** Мастер видит анкету, только если клиент выбрал именно его, заявка активна и прошло не больше суток после начала. */
export function batherMaySeeHealth(x: HealthAccessInput, now: Date = new Date()): boolean {
  return x.viewerIsChosenBather && x.requestStatus === "accepted" && x.at.getTime() > now.getTime() - HEALTH_VIEW_AFTER_MS;
}

/** Анкету пора удалить: заявка закрыта, отменена или завершена, либо с начала парения прошло больше суток. */
export function healthFormExpired(x: { requestStatus: string; at: Date }, now: Date = new Date()): boolean {
  return !(x.requestStatus === "open" || x.requestStatus === "accepted") || x.at.getTime() < now.getTime() - HEALTH_VIEW_AFTER_MS;
}

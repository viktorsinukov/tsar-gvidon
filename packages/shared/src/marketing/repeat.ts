// Повторные заказы и согласие на рекламу (решение Виктора 11.12.2026).
// Реклама по SMS и почте — только с отдельного согласия (38-ФЗ ст. 18): напоминание «пора снова в баню» — реклама.

const DAY = 86_400_000;

/** Напоминаем через 11 месяцев после заказа — к тому же сезону через год. */
export const REPEAT_REMINDER_AFTER_DAYS = 335;
/** Окно, в котором напоминание ещё уместно: старые заказы при запуске рассылки не трогаем. */
export const REPEAT_REMINDER_WINDOW_DAYS = 30;

export interface RepeatCandidate {
  /** Когда баню забрали — заказ закончился. */
  pickupAt: Date;
  /** Заказ завершён. */
  completed: boolean;
  /** Действует согласие на рекламу. */
  marketingConsent: boolean;
  /** У клиента есть заказ, оформленный после этого. */
  hasLaterOrder: boolean;
  /** Напоминание по этому заказу уже отправлено. */
  alreadyReminded: boolean;
}

/** Пора ли напомнить клиенту о повторном заказе. */
export function repeatReminderDue(c: RepeatCandidate, now: Date): boolean {
  if (!c.completed || !c.marketingConsent || c.hasLaterOrder || c.alreadyReminded) return false;
  const age = now.getTime() - c.pickupAt.getTime();
  return age >= REPEAT_REMINDER_AFTER_DAYS * DAY && age < (REPEAT_REMINDER_AFTER_DAYS + REPEAT_REMINDER_WINDOW_DAYS) * DAY;
}

/** Текст напоминания: не длиннее 2 SMS-частей, с отправителем и отпиской. */
export function repeatReminderText(bathTitle: string, link: string): string {
  const title = bathTitle.length > 28 ? `${bathTitle.slice(0, 27)}…` : bathTitle;
  return `Царь Гвидон: год назад вы парились в «${title}». Снова: ${link} Отписаться — в профиле`;
}

/**
 * Бонус за согласие на рекламу: один раз на человека.
 * Повторное согласие после отзыва бонуса не даёт — иначе его можно получать снова и снова.
 */
export function consentBonusDue(input: { givingConsentNow: boolean; alreadyGotBonus: boolean; bonus: number }): number {
  if (!input.givingConsentNow || input.alreadyGotBonus || input.bonus <= 0) return 0;
  return input.bonus;
}

/** Доля вернувшихся клиентов: из тех, у кого есть завершённый заказ, — у скольких их два и больше. */
export function returningShare(completedPerClient: readonly number[]): { clients: number; returning: number; share: number } {
  const clients = completedPerClient.filter((n) => n >= 1).length;
  const returning = completedPerClient.filter((n) => n >= 2).length;
  return { clients, returning, share: clients ? returning / clients : 0 };
}

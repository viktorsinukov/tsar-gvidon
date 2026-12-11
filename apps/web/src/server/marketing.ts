import "server-only";
import { prisma } from "@gvidon/db";
import { DEFAULT_SETTINGS, consentBonusDue, repeatReminderDue, repeatReminderText, returningShare, REPEAT_REMINDER_AFTER_DAYS, REPEAT_REMINDER_WINDOW_DAYS } from "@gvidon/shared";
import { env } from "./env";
import { smsSender } from "./sms";

/**
 * Согласие на рекламу и повторные заказы (решение Виктора 11.12.2026).
 * Реклама по SMS и почте — только с отдельного согласия, которое клиент дал сам (38-ФЗ ст. 18).
 * За согласие — бонус один раз на человека; те же правила проверяет база (bonus_txs_guard, consent_bonus).
 */
export const MARKETING_CONSENT_VERSION = "marketing-2026-12";
const DAY = 86_400_000;

const consentBonusKey = (userId: string) => `consent_bonus:${userId}`;

/** Что показать клиенту: дал ли он уже согласие и положен ли ещё бонус. */
export async function marketingOffer(userId: string): Promise<{ consented: boolean; bonus: number }> {
  const [active, got] = await Promise.all([
    prisma.consent.count({ where: { userId, kind: "marketing", revokedAt: null } }),
    prisma.bonusTx.count({ where: { idempotencyKey: consentBonusKey(userId) } }),
  ]);
  return { consented: active > 0, bonus: consentBonusDue({ givingConsentNow: true, alreadyGotBonus: got > 0, bonus: DEFAULT_SETTINGS.marketing.consentBonus }) };
}

/** Клиент сам отметил согласие на рекламу: записываем согласие и, если ещё не получал, начисляем бонус. Возвращает начисленную сумму. */
export async function giveMarketingConsent(userId: string, ipHash: string | null): Promise<number> {
  const active = await prisma.consent.findFirst({ where: { userId, kind: "marketing", revokedAt: null }, select: { id: true } });
  if (!active) await prisma.consent.create({ data: { userId, kind: "marketing", version: MARKETING_CONSENT_VERSION, ipHash } });
  const got = await prisma.bonusTx.count({ where: { idempotencyKey: consentBonusKey(userId) } });
  const amount = consentBonusDue({ givingConsentNow: true, alreadyGotBonus: got > 0, bonus: DEFAULT_SETTINGS.marketing.consentBonus });
  if (!amount) return 0;
  const r = await prisma.bonusTx.createMany({ data: [{ userId, amount, kind: "consent_bonus", idempotencyKey: consentBonusKey(userId) }], skipDuplicates: true });
  return r.count ? amount : 0;
}

export async function revokeMarketingConsent(userId: string): Promise<void> {
  await prisma.consent.updateMany({ where: { userId, kind: "marketing", revokedAt: null }, data: { revokedAt: new Date() } });
}

/**
 * Напоминание «год назад вы парились…» через 11 месяцев после завершённого заказа.
 * Только клиентам с действующим согласием на рекламу, один раз на заказ, если клиент с тех пор ничего не заказывал.
 */
export async function remindRepeatOrders(now = new Date()): Promise<number> {
  const from = new Date(now.getTime() - (REPEAT_REMINDER_AFTER_DAYS + REPEAT_REMINDER_WINDOW_DAYS) * DAY);
  const to = new Date(now.getTime() - REPEAT_REMINDER_AFTER_DAYS * DAY);
  const orders = await prisma.order.findMany({
    where: { status: "completed", repeatRemindedAt: null, pickupAt: { gt: from, lte: to } },
    select: { id: true, clientId: true, createdAt: true, pickupAt: true, bath: { select: { title: true } }, client: { select: { phone: true, status: true } } },
    orderBy: { pickupAt: "asc" },
    take: 200,
  });
  const link = `${env().APP_ORIGIN ?? ""}/account/orders`;
  let sent = 0;
  const remindedClients = new Set<string>();
  for (const o of orders) {
    if (o.client.status !== "active" || remindedClients.has(o.clientId)) continue;
    const [consent, later] = await Promise.all([
      prisma.consent.count({ where: { userId: o.clientId, kind: "marketing", revokedAt: null } }),
      prisma.order.count({ where: { clientId: o.clientId, createdAt: { gt: o.createdAt }, id: { not: o.id } } }),
    ]);
    if (!repeatReminderDue({ pickupAt: o.pickupAt, completed: true, marketingConsent: consent > 0, hasLaterOrder: later > 0, alreadyReminded: false }, now)) continue;
    const claimed = await prisma.order.updateMany({ where: { id: o.id, repeatRemindedAt: null }, data: { repeatRemindedAt: now } });
    if (!claimed.count) continue;
    remindedClients.add(o.clientId);
    await smsSender().send(o.client.phone, repeatReminderText(o.bath.title, link)).catch(() => undefined);
    sent++;
  }
  return sent;
}

/** Для админки: сколько клиентов вернулось за повторным заказом и сколько дали согласие на рекламу. */
export async function returningReport() {
  const rows = await prisma.order.groupBy({ by: ["clientId"], where: { status: "completed" }, _count: { _all: true } });
  const [consents, reminded] = await Promise.all([
    prisma.consent.count({ where: { kind: "marketing", revokedAt: null } }),
    prisma.order.count({ where: { repeatRemindedAt: { not: null } } }),
  ]);
  return { ...returningShare(rows.map((r) => r._count._all)), consents, reminded };
}

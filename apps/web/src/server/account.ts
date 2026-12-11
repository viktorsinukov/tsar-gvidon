import "server-only";
import { prisma, type Prisma } from "@gvidon/db";
import { DEFAULT_SETTINGS, LEDGER_SIGN, type LedgerKind } from "@gvidon/shared";
import { deleteObject } from "./storage";
import { purgeHealthForms } from "./bathers";

/**
 * Удаление аккаунта и сроки хранения (152-ФЗ ст. 21; ТЗ 15).
 * Персональные данные стираются или обезличиваются; заказы и денежные записи остаются
 * без привязки к личности — их требует бухгалтерский учёт (402-ФЗ, 5 лет).
 */
export type DeleteBlocker = "active_orders" | "active_trips" | "unpaid_balance";

const ACTIVE = ["awaiting_payment", "awaiting_confirmation", "confirmed", "in_transit", "at_client", "pickup", "returned"] as const;

export async function deletionBlockers(userId: string): Promise<DeleteBlocker[]> {
  const [asClient, asOwner, trips, unpaid, payouts] = await Promise.all([
    prisma.order.count({ where: { clientId: userId, status: { in: [...ACTIVE] } } }),
    prisma.order.count({ where: { bath: { ownerId: userId }, status: { in: [...ACTIVE] } } }),
    prisma.trip.count({ where: { driverId: userId, status: "assigned" } }),
    prisma.ledgerEntry.groupBy({ by: ["kind"], where: { recipientId: userId, payoutId: null }, _sum: { amount: true } }),
    prisma.payout.count({ where: { recipientId: userId, status: { not: "paid" }, total: { gt: 0 } } }),
  ]);
  const balance = unpaid.reduce((acc, g) => acc + (LEDGER_SIGN[g.kind as LedgerKind] ?? 1) * Number(g._sum.amount ?? 0), 0);
  const out: DeleteBlocker[] = [];
  if (asClient + asOwner > 0) out.push("active_orders");
  if (trips > 0) out.push("active_trips");
  if (balance > 0 || payouts > 0) out.push("unpaid_balance");
  return out;
}

async function purgeMedia(where: Prisma.MediaFileWhereInput) {
  const files = await prisma.mediaFile.findMany({ where, select: { id: true, storageKey: true }, take: 1000 });
  for (const f of files) {
    await deleteObject(f.storageKey).catch(() => undefined);
    await prisma.mediaFile.delete({ where: { id: f.id } }).catch(() => undefined);
  }
  return files.length;
}

/** Удалить аккаунт: вызывать только после подтверждения кодом и проверки deletionBlockers. */
export async function deleteAccount(userId: string): Promise<void> {
  const now = new Date();
  const baths = await prisma.bath.findMany({ where: { ownerId: userId }, select: { id: true } });
  const bathIds = baths.map((b) => b.id);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { phone: `deleted:${userId}`, name: null, email: null, status: "deleted", deletedAt: now } }),
    prisma.session.deleteMany({ where: { userId } }),
    prisma.telegramChat.deleteMany({ where: { userId } }),
    prisma.pushSubscription.deleteMany({ where: { userId } }),
    prisma.userRole.deleteMany({ where: { userId, role: { not: "client" } } }),
    prisma.consent.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } }),
    prisma.bath.updateMany({ where: { ownerId: userId }, data: { status: "hidden" } }),
    prisma.calendarBlock.deleteMany({ where: { bathId: { in: bathIds }, orderId: null } }),
    prisma.driverProfile.updateMany({ where: { userId }, data: { status: "blocked", onLine: false, moderationNote: "Аккаунт удалён" } }),
    prisma.vehicle.updateMany({ where: { driverId: userId }, data: { vinEnc: null, vinLast4: null, plate: "", color: null, status: "blocked" } }),
    prisma.tripOffer.updateMany({ where: { driverId: userId, status: "pending" }, data: { status: "rejected" } }),
  ]);
  // Документы, фото машин и фото бань — удаляются с хранилищем. Фото актов остаются при заказах (доказательства).
  await purgeMedia({ ownerUserId: userId, kind: { in: ["document", "bath_photo"] } });
}

/** Сроки хранения: всё, что больше не нужно, удаляется по расписанию (cron). */
export async function purgeExpired(now = new Date()): Promise<Record<string, number>> {
  const day = 86_400_000;
  const [otp, sessions, visits] = await Promise.all([
    prisma.otpChallenge.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - day) } } }),
    prisma.session.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: new Date(now.getTime() - 30 * day) } }] } }),
    prisma.referralVisit.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 2 * DEFAULT_SETTINGS.referral.attributionDays * day) } } }),
  ]);
  // Удалённые пользователем файлы — через 7 дней окончательно (время на ошибку и спор).
  const media = await purgeMedia({ status: { in: ["deleted", "rejected"] }, createdAt: { lt: new Date(now.getTime() - 7 * day) } });
  // Анкеты здоровья закрытых и прошедших заявок — сразу (152-ФЗ, ст. 10)
  const healthForms = await purgeHealthForms(now);
  return { otp: otp.count, sessions: sessions.count, referralVisits: visits.count, media, healthForms };
}

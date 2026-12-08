import "server-only";
import { prisma } from "@gvidon/db";
import { filterContacts } from "@gvidon/shared";

/** Отзыв клиента — только по своему завершённому заказу и только один (ТЗ 5.6). Контакты в тексте скрываются. */
export async function createReview(orderId: string, clientId: string, rating: number, text: string): Promise<{ id: string } | "not_found" | "not_completed" | "exists"> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return "not_found";
  const order = await prisma.order.findFirst({ where: { id: orderId, clientId }, select: { id: true, status: true, bathId: true, bath: { select: { ownerId: true, reviewGift: true } }, review: { select: { id: true } } } });
  if (!order) return "not_found";
  if (order.status !== "completed") return "not_completed";
  if (order.review) return "exists";
  try {
    const r = await prisma.review.create({ data: { orderId, bathId: order.bathId, clientId, rating, text: text ? filterContacts(text).text : null } });
    // Подарок за отзыв — если владелец его включил для этой бани (скидку даёт владелец, не платформа)
    if (order.bath.reviewGift === "discount10" || order.bath.reviewGift === "brooms") {
      await prisma.reviewGift.create({ data: { ownerId: order.bath.ownerId, clientId, reviewId: r.id, kind: order.bath.reviewGift } });
    }
    return { id: r.id };
  } catch {
    return "exists"; // параллельная вторая попытка упрётся в уникальность по заказу
  }
}

/** Ответ владельца на отзыв — один раз. */
export async function replyReview(reviewId: string, ownerId: string, text: string): Promise<true | "not_found" | "exists"> {
  if (!/^[0-9a-f-]{36}$/i.test(reviewId)) return "not_found";
  const r = await prisma.review.updateMany({ where: { id: reviewId, reply: null, bath: { ownerId } }, data: { reply: filterContacts(text).text, repliedAt: new Date() } });
  if (r.count === 1) return true;
  const exists = await prisma.review.count({ where: { id: reviewId, bath: { ownerId } } });
  return exists ? "exists" : "not_found";
}

export async function ratingOf(bathIds: string[]): Promise<Map<string, { avg: number; count: number }>> {
  if (bathIds.length === 0) return new Map();
  const rows = await prisma.review.groupBy({ by: ["bathId"], where: { bathId: { in: bathIds }, status: "published" }, _avg: { rating: true }, _count: true });
  return new Map(rows.map((r) => [r.bathId, { avg: Math.round((r._avg.rating ?? 0) * 10) / 10, count: r._count }]));
}

export async function publicReviews(bathId: string) {
  const rows = await prisma.review.findMany({
    where: { bathId, status: "published" },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, rating: true, text: true, reply: true, createdAt: true, clientId: true },
  });
  const names = new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.clientId))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  return rows.map(({ clientId, ...r }) => ({ ...r, author: reviewAuthor(names.get(clientId)) }));
}

/** Имя автора отзыва для публикации: только имя, без фамилии; удалённый аккаунт — «Гость». */
export function reviewAuthor(name: string | null | undefined): string {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return first || "Гость";
}

/** Неиспользованный подарок за отзыв у этого владельца — первый по времени. */
export async function giftFor(clientId: string, ownerId: string) {
  return prisma.reviewGift.findFirst({ where: { clientId, ownerId, usedOrderId: null }, orderBy: { createdAt: "asc" }, select: { id: true, kind: true } });
}

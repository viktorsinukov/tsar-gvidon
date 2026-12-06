import "server-only";
import { prisma } from "@gvidon/db";
import { filterContacts } from "@gvidon/shared";

/** Отзыв клиента — только по своему завершённому заказу и только один (ТЗ 5.6). Контакты в тексте скрываются. */
export async function createReview(orderId: string, clientId: string, rating: number, text: string): Promise<{ id: string } | "not_found" | "not_completed" | "exists"> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return "not_found";
  const order = await prisma.order.findFirst({ where: { id: orderId, clientId }, select: { id: true, status: true, bathId: true, review: { select: { id: true } } } });
  if (!order) return "not_found";
  if (order.status !== "completed") return "not_completed";
  if (order.review) return "exists";
  try {
    const r = await prisma.review.create({ data: { orderId, bathId: order.bathId, clientId, rating, text: text ? filterContacts(text).text : null } });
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
  return prisma.review.findMany({
    where: { bathId, status: "published" },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, rating: true, text: true, reply: true, createdAt: true },
  });
}

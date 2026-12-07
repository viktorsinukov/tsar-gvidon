import "server-only";
import { prisma } from "@gvidon/db";
import { CHAT_PLACEHOLDER, filterContacts } from "@gvidon/shared";
import { listMessages, postMessage } from "./orders";
import { shortRange } from "@/lib/format";

export type ChatRole = "client" | "owner" | "driver" | "bather";

export interface ThreadItem {
  id: string;
  title: string;
  sub: string;
  head: string;
  note: string;
  at: string;
}

/** Поддержка «Царь Гвидон»: один чат на пользователя, создаётся при первом открытии. */
export async function supportThread(userId: string): Promise<string> {
  const t = await prisma.chatThread.findFirst({ where: { orderId: null, members: { some: { userId, role: "support_user" } } }, select: { id: true } });
  if (t) return t.id;
  const created = await prisma.chatThread.create({
    data: { members: { create: [{ userId, role: "support_user" }] }, messages: { create: { text: "Здравствуйте! Это поддержка «Царь Гвидон». Напишите вопрос — ответим с 9:00 до 23:00." } } },
  });
  return created.id;
}

/** Чаты пользователя в роли (прототипы 5.9, 7.3, 10.x): по заказам и поддержка. Вся переписка — через платформу. */
export async function threadsFor(userId: string, role: ChatRole): Promise<ThreadItem[]> {
  const support = await supportThread(userId);
  const memberRoles = role === "bather" ? ["bather"] : role === "driver" ? ["driver"] : [role];
  const threads = await prisma.chatThread.findMany({
    where: { OR: [{ id: support }, { members: { some: { userId, role: { in: memberRoles } } } }] },
    select: { id: true, orderId: true, requestId: true, members: { select: { userId: true, role: true } }, messages: { orderBy: { createdAt: "desc" }, take: 1, select: { text: true, createdAt: true } } },
  });
  const requests = await prisma.batherRequest.findMany({ where: { id: { in: threads.map((t) => t.requestId).filter((x): x is string => !!x) } }, select: { id: true, orderId: true } });
  const orderIds = [...threads.map((t) => t.orderId), ...requests.map((r) => r.orderId)].filter((x): x is string => !!x);
  const orders = await prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, number: true, deliveryAt: true, pickupAt: true, status: true, bath: { select: { title: true } } } });
  const others = await prisma.user.findMany({ where: { id: { in: [...new Set(threads.flatMap((t) => t.members.map((m) => m.userId)))] } }, select: { id: true, name: true } });
  const nameOf = (id: string) => (others.find((u) => u.id === id)?.name ?? "").split(/\s+/)[0] || "";
  const items = threads.map((t) => {
    const last = t.messages[0];
    if (t.id === support) return { id: t.id, title: "Поддержка «Царь Гвидон»", sub: last?.text ?? "", head: "Поддержка «Царь Гвидон»", note: "отвечаем 9:00–23:00", at: (last?.createdAt ?? new Date(0)).toISOString() };
    const reqOrder = t.requestId ? requests.find((r) => r.id === t.requestId)?.orderId : null;
    const o = orders.find((x) => x.id === (t.orderId ?? reqOrder));
    const other = t.members.find((m) => m.userId !== userId);
    const who = other?.role === "client" ? "Клиент" : other?.role === "owner" ? "Владелец" : other?.role === "bather" ? `Банщик ${nameOf(other.userId)}`.trim() : other?.role === "driver" ? `Водитель ${nameOf(other.userId)}`.trim() : "Собеседник";
    const title = o ? `${who} · заказ ${o.number}` : who;
    const head = o ? `${title} · ${shortRange(o.deliveryAt, o.pickupAt)}${role === "client" ? ` · ${o.bath.title}` : ""}` : title;
    const active = o && ["confirmed", "in_transit", "at_client", "pickup"].includes(o.status);
    const note = !o ? "" : active && o.deliveryAt.getTime() - Date.now() <= 3 * 3_600_000 ? "телефоны открыты" : active || o.status === "awaiting_confirmation" ? "телефон откроется за 3 ч до доставки" : "заказ закрыт";
    return { id: t.id, title, sub: last?.text ?? "", head, note, at: (last?.createdAt ?? new Date(0)).toISOString() };
  });
  return items.sort((a, b) => (a.id === support ? 1 : b.id === support ? -1 : b.at.localeCompare(a.at)));
}

async function threadOf(threadId: string, userId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(threadId)) return null;
  return prisma.chatThread.findFirst({ where: { id: threadId, members: { some: { userId } } }, select: { id: true, orderId: true } });
}

export async function threadMessages(threadId: string, userId: string) {
  const t = await threadOf(threadId, userId);
  if (!t) return null;
  if (t.orderId) return listMessages(t.orderId, userId);
  const rows = await prisma.chatMessage.findMany({ where: { threadId: t.id }, orderBy: { createdAt: "asc" }, take: 500 });
  return rows.map((m) => ({ id: m.id, text: m.text, mine: m.authorId === userId, system: m.authorId === null, filtered: m.filtered, at: m.createdAt.toISOString() }));
}

/** Сообщение в чат: для заказов — правила заказа (контакты до 3 ч скрыты), в остальных чатах контакты скрываются всегда. */
export async function threadPost(threadId: string, userId: string, text: string) {
  const t = await threadOf(threadId, userId);
  if (!t) return null;
  if (t.orderId) return postMessage(t.orderId, userId, text);
  const f = filterContacts(text);
  const msg = await prisma.chatMessage.create({ data: { threadId: t.id, authorId: userId, text: f.text || CHAT_PLACEHOLDER, filtered: f.filtered } });
  return { id: msg.id, filtered: f.filtered };
}

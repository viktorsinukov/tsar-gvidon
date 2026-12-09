import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@gvidon/db";
import { audit, clientIp, hashIp, type CrmUser } from "./auth";
import type { CrmError } from "./crm";

/**
 * Единый ящик (этап 3): обращения в поддержку из чата сайта и из Telegram-бота — в одной ленте.
 * CRM читает их только через представления без телефонов; ответ — вставка сообщения в чат пользователя
 * (на сайте он появится сразу, в Telegram его перешлёт сайт, если пользователь писал оттуда). Почта — позже.
 */
export type ThreadRow = { thread_id: string; user_id: string; user_name: string | null; last_text: string; last_at: Date; last_author: "user" | "staff" | "system"; last_source: string; has_telegram: boolean };
export type MessageRow = { id: string; thread_id: string; author_id: string | null; text: string; source: string; created_at: Date; author_kind: "user" | "staff" | "system" };

export type InboxFilter = "waiting" | "mine" | "all" | "closed";

export async function waitingCount(): Promise<number> {
  const r = await prisma.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM crm_support_threads_v t
    LEFT JOIN crm_inbox_state s ON s.thread_id = t.thread_id
    WHERE t.last_author = 'user' AND s.closed_at IS NULL`;
  return r[0]?.n ?? 0;
}

/** Лента обращений. «Ждут ответа» — последним писал пользователь и обращение не закрыто. */
export async function threads(u: CrmUser, filter: InboxFilter) {
  const rows = await prisma.$queryRaw<(ThreadRow & { assignee_id: string | null; closed_at: Date | null })[]>`
    SELECT t.*, s.assignee_id, s.closed_at FROM crm_support_threads_v t
    LEFT JOIN crm_inbox_state s ON s.thread_id = t.thread_id
    ORDER BY t.last_at DESC LIMIT 300`;
  return rows.filter((r) =>
    filter === "waiting" ? r.last_author === "user" && !r.closed_at : filter === "mine" ? r.assignee_id === u.userId && !r.closed_at : filter === "closed" ? !!r.closed_at : !r.closed_at,
  );
}

/** Обращение целиком; каждый просмотр — в журнал (переписка может содержать персональные данные). */
export async function thread(u: CrmUser, id: string, headers: Headers) {
  if (!u.perms.has("inbox.view")) return null;
  const head = await prisma.$queryRaw<ThreadRow[]>`SELECT * FROM crm_support_threads_v WHERE thread_id = ${id}::uuid`;
  const t = head[0];
  if (!t) return null;
  const [messages, state] = await Promise.all([
    prisma.$queryRaw<MessageRow[]>`SELECT * FROM crm_support_messages_v WHERE thread_id = ${id}::uuid ORDER BY created_at ASC LIMIT 500`,
    prisma.crmInboxState.findUnique({ where: { threadId: id } }),
  ]);
  await prisma.crmInboxState.upsert({ where: { threadId: id }, create: { threadId: id, readAt: new Date() }, update: { readAt: new Date() } });
  await audit(u.userId, "crm.inbox.view", hashIp(clientIp(headers)), { threadId: id });
  return { ...t, messages, state };
}

/** Ответ пользователю. Обращение переходит к ответившему (если ни за кем не закреплено) и открывается снова. */
export async function reply(u: CrmUser, threadId: string, text: string, headers: Headers): Promise<{ ok: true } | { error: CrmError }> {
  if (!u.perms.has("inbox.edit")) return { error: "forbidden" };
  const body = text.trim().slice(0, 4000);
  if (!body) return { error: "not_found" };
  const exists = await prisma.$queryRaw<{ ok: number }[]>`SELECT 1 AS ok FROM crm_support_threads_v WHERE thread_id = ${threadId}::uuid`;
  if (!exists.length) return { error: "not_found" };
  await prisma.$executeRaw`
    INSERT INTO chat_messages (id, thread_id, author_id, text, filtered, source)
    VALUES (${randomUUID()}::uuid, ${threadId}::uuid, ${u.userId}::uuid, ${body}, false, 'crm')`;
  const st = await prisma.crmInboxState.findUnique({ where: { threadId } });
  await prisma.crmInboxState.upsert({
    where: { threadId },
    create: { threadId, assigneeId: u.userId, readAt: new Date() },
    update: { assigneeId: st?.assigneeId ?? u.userId, closedAt: null, readAt: new Date() },
  });
  await audit(u.userId, "crm.inbox.reply", hashIp(clientIp(headers)), { threadId });
  return { ok: true };
}

export async function setState(u: CrmUser, threadId: string, action: "take" | "close" | "reopen"): Promise<{ ok: true } | { error: CrmError }> {
  if (!u.perms.has("inbox.edit")) return { error: "forbidden" };
  const exists = await prisma.$queryRaw<{ ok: number }[]>`SELECT 1 AS ok FROM crm_support_threads_v WHERE thread_id = ${threadId}::uuid`;
  if (!exists.length) return { error: "not_found" };
  const data = action === "take" ? { assigneeId: u.userId } : action === "close" ? { closedAt: new Date() } : { closedAt: null };
  await prisma.crmInboxState.upsert({ where: { threadId }, create: { threadId, ...data }, update: data });
  return { ok: true };
}

import "server-only";
import { prisma } from "@gvidon/db";
import { effectivePermissions } from "@gvidon/shared";
import { env } from "./env";
import { sendToUser, telegramEnabled } from "./telegram";

/**
 * Напоминания сотрудникам в Telegram (ежеминутный обход /api/cron/sweep):
 * — задача CRM: за 15 минут до срока или сразу, если уже просрочена (один раз на задачу);
 * — новое обращение в поддержку, ждущее ответа дольше 2 минут: тому, кто его ведёт, или всем, кто отвечает на обращения.
 * В текстах нет телефонов и адресов; ссылка ведёт в CRM, вход — через админку.
 */
const KIND: Record<string, string> = { call: "Звонок", meeting: "Встреча", email: "Письмо", other: "Дело" };

export async function crmStaffReminders(): Promise<{ tasks: number; inbox: number }> {
  if (!telegramEnabled()) return { tasks: 0, inbox: 0 };
  const crm = env().CRM_ORIGIN ?? "";
  let tasks = 0;
  const due = await prisma.crmTask.findMany({
    where: { doneAt: null, remindedAt: null, dueAt: { lte: new Date(Date.now() + 15 * 60_000) } },
    take: 200,
    select: { id: true, title: true, kind: true, dueAt: true, assigneeId: true, dealId: true, deal: { select: { title: true } } },
  });
  for (const t of due) {
    const claimed = await prisma.crmTask.updateMany({ where: { id: t.id, remindedAt: null }, data: { remindedAt: new Date() } });
    if (claimed.count === 0) continue;
    const late = t.dueAt.getTime() < Date.now();
    const at = t.dueAt.toLocaleString("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const text = `${late ? "⏰ Просрочена задача" : "🔔 Через 15 минут"}: ${KIND[t.kind] ?? "Дело"} — ${t.title}\nСрок: ${at}${t.deal ? `\nСделка: ${t.deal.title}` : ""}${crm ? `\n${crm}${t.dealId ? `/deals/${t.dealId}` : "/tasks"}` : ""}`;
    if (await sendToUser(t.assigneeId, text)) tasks++;
  }

  let inbox = 0;
  const waiting = await prisma.$queryRaw<{ thread_id: string; user_name: string | null; last_text: string; last_at: Date; assignee_id: string | null }[]>`
    SELECT t.thread_id, t.user_name, t.last_text, t.last_at, s.assignee_id
    FROM crm_support_threads_v t LEFT JOIN crm_inbox_state s ON s.thread_id = t.thread_id
    WHERE t.last_author = 'user' AND s.closed_at IS NULL
      AND t.last_at < now() - interval '2 minutes' AND t.last_at > now() - interval '1 day'
      AND (s.notified_at IS NULL OR s.notified_at < t.last_at)
    ORDER BY t.last_at DESC
    LIMIT 50`;
  if (waiting.length) {
    const responders = await inboxResponders();
    for (const w of waiting) {
      await prisma.crmInboxState.upsert({ where: { threadId: w.thread_id }, create: { threadId: w.thread_id, notifiedAt: w.last_at }, update: { notifiedAt: w.last_at } });
      const to = w.assignee_id ? [w.assignee_id] : responders;
      const text = `💬 Ждёт ответа: ${w.user_name ?? "Пользователь"}\n«${w.last_text.slice(0, 200)}»${crm ? `\n${crm}/inbox/${w.thread_id}` : ""}`;
      for (const userId of to) if (await sendToUser(userId, text)) inbox++;
    }
  }
  return { tasks, inbox };
}

/** Сотрудники с правом отвечать на обращения и привязанным Telegram. */
async function inboxResponders(): Promise<string[]> {
  const linked = await prisma.telegramChat.findMany({ select: { userId: true } });
  if (!linked.length) return [];
  const ids = linked.map((l) => l.userId);
  const [sys, custom] = await Promise.all([
    prisma.staffMember.findMany({ where: { userId: { in: ids } }, select: { userId: true, role: true } }),
    prisma.staffCustomRoleMember.findMany({ where: { userId: { in: ids } }, select: { userId: true, role: { select: { permissions: true } } } }),
  ]);
  return ids.filter((id) =>
    effectivePermissions(
      sys.filter((s) => s.userId === id).map((s) => s.role),
      custom.filter((c) => c.userId === id).map((c) => c.role.permissions),
    ).has("inbox.edit"),
  );
}

import "server-only";
import { prisma, type CrmTaskKind } from "@gvidon/db";
import type { CrmUser } from "./auth";
import { can, visibleContact, visibleDeal, type CrmError } from "./crm";

export const TASK_KINDS: Record<CrmTaskKind, string> = { call: "Звонок", meeting: "Встреча", email: "Письмо", other: "Дело" };

/** Дата и время по Москве из формы → момент времени. */
export function mskMoment(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time}:00+03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Начало суток по Москве со сдвигом в днях. */
function mskDayStart(offsetDays: number): Date {
  const now = new Date(Date.now() + 3 * 3_600_000);
  const day = now.toISOString().slice(0, 10);
  return new Date(new Date(`${day}T00:00:00+03:00`).getTime() + offsetDays * 86_400_000);
}

const taskScope = (u: CrmUser) => (can(u, "crm.all") ? {} : { assigneeId: u.userId });

export async function createTask(
  u: CrmUser,
  input: { title: string; kind: CrmTaskKind; dueAt: Date; dealId?: string; contactId?: string; assigneeId?: string },
): Promise<{ id: string } | { error: CrmError }> {
  if (!can(u, "crm.edit")) return { error: "forbidden" };
  // Поручить другому может только тот, кто видит все записи
  const assigneeId = input.assigneeId && input.assigneeId !== u.userId ? (can(u, "crm.all") ? input.assigneeId : null) : u.userId;
  if (!assigneeId) return { error: "forbidden" };
  let dealId: string | null = null;
  let contactId: string | null = null;
  if (input.dealId) {
    const d = await visibleDeal(u, input.dealId);
    if (!d) return { error: "not_found" };
    dealId = d.id;
    contactId = d.contactId;
  } else if (input.contactId) {
    const c = await visibleContact(u, input.contactId);
    if (!c) return { error: "not_found" };
    contactId = c.id;
  }
  const t = await prisma.crmTask.create({ data: { title: input.title.trim().slice(0, 300), kind: input.kind, dueAt: input.dueAt, dealId, contactId, assigneeId, createdBy: u.userId }, select: { id: true } });
  await prisma.crmActivity.create({ data: { dealId, contactId, authorId: u.userId, kind: "task", text: `Задача: ${TASK_KINDS[input.kind]} — ${input.title.trim().slice(0, 300)}` } });
  return t;
}

/** Выполнить задачу: отметка и запись в историю сделки или контакта. */
export async function completeTask(u: CrmUser, id: string): Promise<{ ok: true; dealId: string | null; contactId: string | null } | { error: CrmError }> {
  if (!can(u, "crm.edit")) return { error: "forbidden" };
  const t = await prisma.crmTask.findFirst({ where: { id, ...taskScope(u) } });
  if (!t) return { error: "not_found" };
  if (t.doneAt) return { ok: true, dealId: t.dealId, contactId: t.contactId };
  await prisma.$transaction([
    prisma.crmTask.update({ where: { id: t.id }, data: { doneAt: new Date() } }),
    prisma.crmActivity.create({ data: { dealId: t.dealId, contactId: t.contactId, authorId: u.userId, kind: "task_done", text: `Выполнено: ${TASK_KINDS[t.kind]} — ${t.title}` } }),
  ]);
  return { ok: true, dealId: t.dealId, contactId: t.contactId };
}

export async function overdueCount(u: CrmUser): Promise<number> {
  return prisma.crmTask.count({ where: { ...taskScope(u), doneAt: null, dueAt: { lt: new Date() } } });
}

const taskSelect = { id: true, title: true, kind: true, dueAt: true, doneAt: true, assigneeId: true, deal: { select: { id: true, title: true } }, contact: { select: { id: true, name: true } } } as const;

/** «Мои задачи» по группам: просрочено, сегодня, завтра, позже и недавно выполненные. */
export async function myTasks(u: CrmUser) {
  const [open, done] = await Promise.all([
    prisma.crmTask.findMany({ where: { ...taskScope(u), doneAt: null }, orderBy: { dueAt: "asc" }, take: 300, select: taskSelect }),
    prisma.crmTask.findMany({ where: { ...taskScope(u), doneAt: { not: null } }, orderBy: { doneAt: "desc" }, take: 20, select: taskSelect }),
  ]);
  const now = Date.now();
  const tomorrow = mskDayStart(1).getTime();
  const after = mskDayStart(2).getTime();
  return {
    overdue: open.filter((t) => t.dueAt.getTime() < now),
    today: open.filter((t) => t.dueAt.getTime() >= now && t.dueAt.getTime() < tomorrow),
    tomorrow: open.filter((t) => t.dueAt.getTime() >= tomorrow && t.dueAt.getTime() < after),
    later: open.filter((t) => t.dueAt.getTime() >= after),
    done,
  };
}

/** Открытые задачи сделки или контакта (для карточек). */
export async function openTasksFor(u: CrmUser, where: { dealId: string } | { contactId: string }) {
  return prisma.crmTask.findMany({ where: { ...where, ...taskScope(u), doneAt: null }, orderBy: { dueAt: "asc" }, select: taskSelect });
}

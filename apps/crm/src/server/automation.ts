import "server-only";
import { prisma } from "@gvidon/db";
import { AUTOMATION_ID, contactPhone, findSiteUser } from "./crm";

/**
 * Автоматизации CRM (этап 4). Сделки владельцев бань двигаются сами по событиям сайта:
 * зарегистрировался → анкета бани на модерации → баня опубликована → первый заказ → первый заказ выполнен.
 * Без очередей и ежеминутных задач: состояние сверяется с сайтом при работе в CRM, не чаще раза в минуту.
 */
const EVERY_MS = Number(process.env.CRM_SYNC_EVERY_MS ?? 60_000);
let lastRun = 0;
let running: Promise<void> | null = null;

type Progress = { registered: boolean; bath_moderation: boolean; bath_published: boolean; first_order: boolean; first_order_done: boolean };
const EVENT_TEXT: Record<string, string> = {
  registered: "владелец зарегистрировался на сайте",
  bath_moderation: "анкета бани отправлена на модерацию",
  bath_published: "баня опубликована",
  first_order: "получен первый заказ",
  first_order_done: "первый заказ выполнен",
};

export function syncAutomation(): Promise<void> {
  if (running) return running;
  if (Date.now() - lastRun < EVERY_MS) return Promise.resolve();
  lastRun = Date.now();
  running = (async () => {
    try {
      await relinkContacts();
      await advanceDeals();
    } catch (e) {
      console.error(JSON.stringify({ level: "error", kind: "crm_automation", message: e instanceof Error ? e.message : String(e) }));
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Контакты из открытых сделок с автоэтапами, ещё не связанные с пользователем сайта: ищем по телефону. */
async function relinkContacts() {
  const contacts = await prisma.crmContact.findMany({
    where: { siteUserId: null, phoneEnc: { not: null }, deals: { some: { status: "open", pipeline: { stages: { some: { autoEvent: { not: null } } } } } } },
    select: { id: true, phoneEnc: true },
    // Очередь: сначала не проверявшиеся, затем давно проверенные — иначе первые 100 непривязанных заслоняют остальных
    orderBy: { relinkCheckedAt: { sort: "asc", nulls: "first" } },
    take: 100,
  });
  for (const c of contacts) {
    const phone = contactPhone(c);
    const userId = phone ? await findSiteUser(phone) : null;
    if (userId) await prisma.crmContact.update({ where: { id: c.id }, data: { siteUserId: userId } });
  }
  // Отметка о проверке без изменения updated_at (по нему сортируется список контактов)
  const ids = contacts.map((c) => c.id);
  if (ids.length) await prisma.$executeRaw`UPDATE crm_contacts SET relink_checked_at = now() WHERE id = ANY(${ids}::uuid[])`;
}

/** Открытые сделки со связанным пользователем: переводим вперёд до самого дальнего достигнутого автоэтапа. */
async function advanceDeals() {
  const deals = await prisma.crmDeal.findMany({
    where: { status: "open", contact: { siteUserId: { not: null } }, pipeline: { stages: { some: { autoEvent: { not: null } } } } },
    select: { id: true, contactId: true, stageId: true, stage: { select: { sort: true, name: true } }, contact: { select: { siteUserId: true } }, pipeline: { select: { stages: { where: { autoEvent: { not: null } }, orderBy: { sort: "desc" }, select: { id: true, sort: true, name: true, autoEvent: true } } } } },
    take: 500,
  });
  const cache = new Map<string, Progress>();
  for (const d of deals) {
    const userId = d.contact.siteUserId;
    if (!userId) continue;
    let p = cache.get(userId);
    if (!p) {
      const rows = await prisma.$queryRaw<Progress[]>`SELECT * FROM crm_owner_progress(${userId}::uuid)`;
      p = rows[0] ?? { registered: false, bath_moderation: false, bath_published: false, first_order: false, first_order_done: false };
      cache.set(userId, p);
    }
    const reached = d.pipeline.stages.find((s) => s.autoEvent && p[s.autoEvent as keyof Progress] === true);
    if (!reached || reached.sort <= d.stage.sort) continue;
    // Перевод только если сделку никто не двигал параллельно
    const moved = await prisma.crmDeal.updateMany({ where: { id: d.id, stageId: d.stageId, status: "open" }, data: { stageId: reached.id, stageChangedAt: new Date() } });
    if (moved.count === 0) continue;
    await prisma.crmActivity.create({
      data: { dealId: d.id, contactId: d.contactId, authorId: AUTOMATION_ID, kind: "auto", text: `Автоматически: ${d.stage.name} → ${reached.name} (${EVENT_TEXT[reached.autoEvent ?? ""] ?? "событие сайта"})` },
    });
  }
}

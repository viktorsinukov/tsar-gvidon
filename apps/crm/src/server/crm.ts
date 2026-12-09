import "server-only";
import { createHmac } from "node:crypto";
import { prisma, Prisma, type CrmContactKind } from "@gvidon/db";
import { normalizeRuPhone, type Permission } from "@gvidon/shared";
import { decryptFieldText, encryptField, parseKeyring, type Keyring } from "@gvidon/shared/server";
import { audit, clientIp, hashIp, type CrmUser } from "./auth";
import { env } from "./env";

let ring: Keyring | undefined;
const keyring = () => (ring ??= parseKeyring(env().CRM_DATA_KEYS));
const phoneKey = (phone: string) => createHmac("sha256", env().CRM_INDEX_KEY).update(`phone:${phone}`).digest("hex");

/** Для телефонии: тот же индекс и ключ шифрования, что у контактов. */
export const phoneIndex = phoneKey;
export const encryptCrm = (text: string, context: string) => new Uint8Array(encryptField(keyring(), text, context));
export const decryptCrm = (blob: Uint8Array, context: string) => decryptFieldText(keyring(), blob, context);

/** Автор записей, сделанных автоматизацией (не сотрудник). */
export const AUTOMATION_ID = "00000000-0000-0000-0000-000000000000";

export const can = (u: CrmUser, p: Permission) => u.perms.has(p);

/** Телефон контакта в открытом виде — только для серверных задач (поиск пользователя сайта), не для показа. */
export function contactPhone(c: { id: string; phoneEnc: Uint8Array | null }): string | null {
  return c.phoneEnc ? decryptFieldText(keyring(), c.phoneEnc, `crm_contact_phone:${c.id}`) : null;
}

/** id пользователя сайта с этим телефоном (или null). Функция в базе отдаёт только id. */
export async function findSiteUser(phone: string): Promise<string | null> {
  const r = await prisma.$queryRaw<{ id: string | null }[]>`SELECT crm_find_user_by_phone(${phone}) AS id`;
  return r[0]?.id ?? null;
}

/** «Только свои» (ответственный — сотрудник) без права crm.all — проверка на сервере, а не скрытие в интерфейсе. */
export function ownScope(u: CrmUser): { ownerId?: string } {
  return can(u, "crm.all") ? {} : { ownerId: u.userId };
}

export async function staffNames(): Promise<Map<string, string>> {
  const rows = await prisma.$queryRaw<{ user_id: string; name: string | null }[]>`SELECT user_id, name FROM crm_staff_access_v`;
  return new Map([...rows.map((r): [string, string] => [r.user_id, r.name ?? "Сотрудник"]), [AUTOMATION_ID, "Автоматизация"]]);
}

export async function pipelines() {
  return prisma.crmPipeline.findMany({ orderBy: { sort: "asc" }, include: { stages: { orderBy: { sort: "asc" } } } });
}

/** Доска воронки: открытые сделки по этапам, просроченные по сроку этапа отмечены. */
export async function board(u: CrmUser, pipelineKey: string) {
  const all = await pipelines();
  const pipeline = all.find((p) => p.key === pipelineKey) ?? all[0];
  if (!pipeline) return null;
  const deals = await prisma.crmDeal.findMany({
    where: { pipelineId: pipeline.id, status: "open", ...ownScope(u) },
    orderBy: { stageChangedAt: "asc" },
    select: { id: true, title: true, amountKopecks: true, stageId: true, ownerId: true, stageChangedAt: true, expectedClose: true, contact: { select: { name: true, company: true } } },
  });
  const now = Date.now();
  return {
    all,
    pipeline,
    columns: pipeline.stages.map((st) => ({
      stage: st,
      deals: deals
        .filter((d) => d.stageId === st.id)
        .map((d) => ({ ...d, overdue: st.normDays !== null && now - d.stageChangedAt.getTime() > st.normDays * 86_400_000 })),
    })),
  };
}

export type ContactInput = { kind: CrmContactKind; name: string; company?: string; position?: string; city?: string; phone?: string; email?: string; source?: string; consentPd: boolean; consentAds: boolean; consentNote?: string };
export type CrmError = "forbidden" | "not_found" | "bad_input" | "bad_phone" | "no_consent" | "contact_exists" | "bad_stage" | "bad_reason" | "closed";

/** Новый контакт: телефон и почта шифруются, повтор номера — ошибка с отсылкой к существующему контакту. */
export async function createContact(u: CrmUser, input: ContactInput, headers: Headers): Promise<{ id: string } | { error: CrmError; existingId?: string }> {
  if (!can(u, "crm.edit")) return { error: "forbidden" };
  // Основание обработки обязательно: согласие или пометка «персональное деловое предложение» с источником
  if (!input.consentPd && !input.consentNote?.trim()) return { error: "no_consent" };
  let phone: string | null = null;
  if (input.phone?.trim()) {
    phone = normalizeRuPhone(input.phone);
    if (!phone) return { error: "bad_phone" };
    const dup = await prisma.crmContact.findUnique({ where: { phoneHash: phoneKey(phone) }, select: { id: true } });
    if (dup) return { error: "contact_exists", existingId: dup.id };
  }
  const id = crypto.randomUUID();
  const now = new Date();
  await prisma.crmContact.create({
    data: {
      id,
      kind: input.kind,
      name: input.name.trim(),
      company: input.company?.trim() || null,
      position: input.position?.trim() || null,
      city: input.city?.trim() || null,
      source: input.source?.trim() || null,
      ...(phone ? { phoneHash: phoneKey(phone), phoneEnc: new Uint8Array(encryptField(keyring(), phone, `crm_contact_phone:${id}`)), phoneLast4: phone.slice(-4) } : {}),
      ...(input.email?.trim() ? { emailEnc: new Uint8Array(encryptField(keyring(), input.email.trim().toLowerCase(), `crm_contact_email:${id}`)) } : {}),
      consentPdAt: input.consentPd ? now : null,
      consentAdsAt: input.consentAds ? now : null,
      consentNote: input.consentNote?.trim() || null,
      siteUserId: phone ? await findSiteUser(phone) : null,
      ownerId: u.userId,
      createdBy: u.userId,
    },
  });
  await prisma.crmActivity.create({ data: { contactId: id, authorId: u.userId, kind: "created", text: "Контакт создан", data: { source: input.source ?? null } } });
  await audit(u.userId, "crm.contact.create", hashIp(clientIp(headers)), { contactId: id });
  return { id };
}

export async function visibleContact(u: CrmUser, id: string) {
  return prisma.crmContact.findFirst({ where: { id, ...ownScope(u) } });
}

/** Полный номер — только с правом crm.pii, только своему контакту (или с crm.all), каждый показ — в журнал. */
export async function revealPhone(u: CrmUser, id: string, headers: Headers): Promise<{ phone: string } | { error: CrmError }> {
  if (!can(u, "crm.pii")) return { error: "forbidden" };
  const c = await visibleContact(u, id);
  if (!c?.phoneEnc) return { error: "not_found" };
  await audit(u.userId, "crm.contact.reveal_phone", hashIp(clientIp(headers)), { contactId: id });
  await prisma.crmActivity.create({ data: { contactId: id, authorId: u.userId, kind: "pii", text: "Показан телефон" } });
  return { phone: decryptFieldText(keyring(), c.phoneEnc, `crm_contact_phone:${id}`) };
}

export async function createDeal(
  u: CrmUser,
  input: { pipelineId: string; title: string; contactId: string; amountRub?: number; source?: string; expectedClose?: string },
  headers: Headers,
): Promise<{ id: string } | { error: CrmError }> {
  if (!can(u, "crm.edit")) return { error: "forbidden" };
  const [pipeline, contact] = await Promise.all([
    prisma.crmPipeline.findUnique({ where: { id: input.pipelineId }, include: { stages: { orderBy: { sort: "asc" }, take: 1 } } }),
    visibleContact(u, input.contactId),
  ]);
  const first = pipeline?.stages[0];
  if (!pipeline || !first || !contact) return { error: "not_found" };
  const deal = await prisma.crmDeal.create({
    data: {
      pipelineId: pipeline.id,
      stageId: first.id,
      contactId: contact.id,
      title: input.title.trim(),
      amountKopecks: input.amountRub ? Math.round(input.amountRub * 100) : null,
      source: input.source?.trim() || null,
      expectedClose: input.expectedClose ? new Date(`${input.expectedClose}T00:00:00Z`) : null,
      ownerId: u.userId,
      createdBy: u.userId,
    },
    select: { id: true },
  });
  await prisma.crmActivity.create({ data: { dealId: deal.id, contactId: contact.id, authorId: u.userId, kind: "created", text: `Сделка создана на этапе «${first.name}»` } });
  await audit(u.userId, "crm.deal.create", hashIp(clientIp(headers)), { dealId: deal.id, pipeline: pipeline.key });
  return deal;
}

export async function visibleDeal(u: CrmUser, id: string) {
  return prisma.crmDeal.findFirst({
    where: { id, ...ownScope(u) },
    include: { pipeline: { include: { stages: { orderBy: { sort: "asc" } } } }, stage: true, contact: true, activities: { orderBy: { createdAt: "desc" }, take: 100 } },
  });
}

/** Перевод по этапам — только в своей воронке и только открытой сделки; в историю пишется «откуда → куда». */
export async function moveDeal(u: CrmUser, dealId: string, stageId: string): Promise<{ ok: true } | { error: CrmError }> {
  if (!can(u, "crm.edit")) return { error: "forbidden" };
  const deal = await visibleDeal(u, dealId);
  if (!deal) return { error: "not_found" };
  if (deal.status !== "open") return { error: "closed" };
  const to = deal.pipeline.stages.find((s) => s.id === stageId);
  if (!to) return { error: "bad_stage" };
  if (to.id === deal.stageId) return { ok: true };
  await prisma.$transaction([
    prisma.crmDeal.update({ where: { id: deal.id }, data: { stageId: to.id, stageChangedAt: new Date() } }),
    prisma.crmActivity.create({ data: { dealId: deal.id, contactId: deal.contactId, authorId: u.userId, kind: "stage", text: `${deal.stage.name} → ${to.name}`, data: { from: deal.stageId, to: to.id } } }),
  ]);
  return { ok: true };
}

/** Закрыть сделку: выиграна или проиграна (причина — из списка воронки). */
export async function closeDeal(u: CrmUser, dealId: string, result: "won" | "lost", reason: string | undefined, headers: Headers): Promise<{ ok: true } | { error: CrmError }> {
  if (!can(u, "crm.edit")) return { error: "forbidden" };
  const deal = await visibleDeal(u, dealId);
  if (!deal) return { error: "not_found" };
  if (deal.status !== "open") return { error: "closed" };
  if (result === "lost" && (!reason || !deal.pipeline.lostReasons.includes(reason))) return { error: "bad_reason" };
  await prisma.$transaction([
    prisma.crmDeal.update({ where: { id: deal.id }, data: { status: result, lostReason: result === "lost" ? reason : null, closedAt: new Date() } }),
    prisma.crmActivity.create({ data: { dealId: deal.id, contactId: deal.contactId, authorId: u.userId, kind: result, text: result === "won" ? "Сделка выиграна" : `Сделка проиграна: ${reason}` } }),
  ]);
  await audit(u.userId, `crm.deal.${result}`, hashIp(clientIp(headers)), { dealId: deal.id });
  return { ok: true };
}

export async function addNote(u: CrmUser, target: { dealId?: string; contactId?: string }, text: string): Promise<{ ok: true } | { error: CrmError }> {
  if (!can(u, "crm.edit")) return { error: "forbidden" };
  if (target.dealId) {
    const d = await visibleDeal(u, target.dealId);
    if (!d) return { error: "not_found" };
    await prisma.crmActivity.create({ data: { dealId: d.id, contactId: d.contactId, authorId: u.userId, kind: "note", text: text.trim().slice(0, 4000) } });
    return { ok: true };
  }
  if (target.contactId) {
    const c = await visibleContact(u, target.contactId);
    if (!c) return { error: "not_found" };
    await prisma.crmActivity.create({ data: { contactId: c.id, authorId: u.userId, kind: "note", text: text.trim().slice(0, 4000) } });
    return { ok: true };
  }
  return { error: "not_found" };
}

/** Список контактов: поиск по имени, компании или последним 4 цифрам телефона; телефон — только маской. */
export async function contacts(u: CrmUser, q: string) {
  const term = q.trim().slice(0, 80);
  const where: Prisma.CrmContactWhereInput = {
    ...ownScope(u),
    ...(term
      ? /^\d{4}$/.test(term)
        ? { phoneLast4: term }
        : { OR: [{ name: { contains: term, mode: "insensitive" } }, { company: { contains: term, mode: "insensitive" } }] }
      : {}),
  };
  return prisma.crmContact.findMany({ where, orderBy: { updatedAt: "desc" }, take: 100, select: { id: true, kind: true, name: true, company: true, city: true, phoneLast4: true, ownerId: true, consentPdAt: true, _count: { select: { deals: true } } } });
}

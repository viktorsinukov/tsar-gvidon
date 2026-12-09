import "server-only";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { appendFile } from "node:fs/promises";
import { prisma, type CrmCallDirection } from "@gvidon/db";
import { normalizeRuPhone } from "@gvidon/shared";
import { z } from "zod";
import type { CrmUser } from "./auth";
import { AUTOMATION_ID, can, decryptCrm, encryptCrm, ownScope, phoneIndex, visibleContact, type CrmError } from "./crm";
import { env } from "./env";

/**
 * Телефония (этап 5) — каркас под любого оператора. Оператор (или посредник) присылает события звонка
 * в одном формате; CRM находит контакт по номеру, пишет звонок в историю, на пропущенный ставит задачу «Перезвонить».
 * Звонок из карточки — команда оператору «соедини мой внутренний номер с клиентом».
 * Запись разговора остаётся у оператора: в CRM только её идентификатор, выгрузка записей запрещена.
 */
export const telephonyEnabled = () => env().TELEPHONY_PROVIDER !== "off";

/** Событие звонка в нашем формате (generic). Адаптер конкретного оператора будет переводить его события сюда. */
const Event = z.object({
  callId: z.string().min(1).max(100),
  event: z.enum(["ringing", "answered", "ended", "missed", "failed"]),
  direction: z.enum(["inbound", "outbound"]),
  phone: z.string().max(30),
  extension: z.string().max(20).optional(),
  durationSec: z.number().int().min(0).max(86_400).optional(),
  recordingRef: z.string().max(300).optional(),
});
export type CallEvent = z.infer<typeof Event>;

export function webhookAuthorized(given: string | null): boolean {
  const secret = env().TELEPHONY_WEBHOOK_SECRET;
  if (!telephonyEnabled() || secret.length < 32 || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function parseEvents(body: unknown): CallEvent[] | null {
  const list = Array.isArray(body) ? body : [body];
  const parsed = list.slice(0, 50).map((x) => Event.safeParse(x));
  return parsed.every((p) => p.success) ? parsed.map((p) => (p as { data: CallEvent }).data) : null;
}

const fmtDuration = (sec: number) => (sec < 60 ? `${sec} с` : `${Math.round(sec / 60)} мин`);

/** Применить событие: создать или обновить звонок, при завершении — история и (для пропущенного) задача владельцу контакта. */
export async function applyEvent(provider: string, e: CallEvent): Promise<void> {
  const phone = normalizeRuPhone(e.phone);
  let call = await prisma.crmCall.findUnique({ where: { provider_providerCallId: { provider, providerCallId: e.callId } } });
  if (!call) {
    const id = randomUUID();
    const contact = phone ? await prisma.crmContact.findUnique({ where: { phoneHash: phoneIndex(phone) }, select: { id: true } }) : null;
    const deal = contact ? await prisma.crmDeal.findFirst({ where: { contactId: contact.id, status: "open" }, orderBy: { updatedAt: "desc" }, select: { id: true } }) : null;
    const staff = e.extension ? await prisma.crmStaffPhone.findUnique({ where: { extension: e.extension }, select: { userId: true } }) : null;
    call = await prisma.crmCall.create({
      data: {
        id,
        provider,
        providerCallId: e.callId,
        direction: e.direction as CrmCallDirection,
        ...(phone ? { phoneHash: phoneIndex(phone), phoneEnc: encryptCrm(phone, `crm_call_phone:${id}`), phoneLast4: phone.slice(-4) } : {}),
        contactId: contact?.id ?? null,
        dealId: deal?.id ?? null,
        staffId: staff?.userId ?? null,
        extension: e.extension ?? null,
      },
    });
  }
  if (call.status === "completed" || call.status === "missed" || call.status === "failed") return;
  const now = new Date();
  if (e.event === "ringing") return;
  if (e.event === "answered") {
    const staff = !call.staffId && e.extension ? await prisma.crmStaffPhone.findUnique({ where: { extension: e.extension }, select: { userId: true } }) : null;
    await prisma.crmCall.update({ where: { id: call.id }, data: { status: "answered", answeredAt: now, ...(staff ? { staffId: staff.userId, extension: e.extension } : {}) } });
    return;
  }
  const answered = !!call.answeredAt && e.event === "ended";
  const status = answered ? "completed" : call.direction === "inbound" ? "missed" : "failed";
  const durationSec = answered ? (e.durationSec ?? Math.round((now.getTime() - (call.answeredAt ?? now).getTime()) / 1000)) : 0;
  const done = await prisma.crmCall.updateMany({ where: { id: call.id, endedAt: null }, data: { status, endedAt: now, durationSec, recordingRef: e.recordingRef ?? null } });
  if (done.count === 0) return;
  const text =
    status === "completed"
      ? `${call.direction === "inbound" ? "Входящий" : "Исходящий"} звонок, ${fmtDuration(durationSec)}`
      : status === "missed"
        ? "Пропущенный входящий звонок"
        : "Исходящий звонок без ответа";
  if (call.contactId) await prisma.crmActivity.create({ data: { contactId: call.contactId, dealId: call.dealId, authorId: call.staffId ?? AUTOMATION_ID, kind: "call", text, data: { callId: call.id } } });
  // Пропущенный от известного контакта — задача «Перезвонить» его ответственному, срок — сейчас
  if (status === "missed" && call.contactId) {
    const c = await prisma.crmContact.findUnique({ where: { id: call.contactId }, select: { name: true, ownerId: true } });
    if (c) await prisma.crmTask.create({ data: { title: `Перезвонить: ${c.name} (пропущенный звонок)`, kind: "call", dueAt: now, contactId: call.contactId, dealId: call.dealId, assigneeId: c.ownerId, createdBy: AUTOMATION_ID } });
  }
}

/** Звонок из карточки: оператор соединяет внутренний номер сотрудника с клиентом. */
export async function callContact(u: CrmUser, contactId: string): Promise<{ ok: true } | { error: CrmError | "no_extension" | "telephony_off" | "provider_error" }> {
  if (!can(u, "crm.edit")) return { error: "forbidden" };
  if (!telephonyEnabled()) return { error: "telephony_off" };
  const c = await visibleContact(u, contactId);
  if (!c?.phoneEnc) return { error: "not_found" };
  const ext = await prisma.crmStaffPhone.findUnique({ where: { userId: u.userId } });
  if (!ext) return { error: "no_extension" };
  const phone = decryptCrm(c.phoneEnc, `crm_contact_phone:${c.id}`);
  const callId = randomUUID();
  const e = env();
  if (e.TELEPHONY_PROVIDER === "test") {
    await appendFile(e.TELEPHONY_FILE_PATH, JSON.stringify({ action: "originate", callId, extension: ext.extension, phoneLast4: phone.slice(-4), at: new Date().toISOString() }) + "\n", { mode: 0o600 });
  } else {
    if (!e.TELEPHONY_ORIGINATE_URL) return { error: "telephony_off" };
    const r = await fetch(e.TELEPHONY_ORIGINATE_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-telephony-secret": e.TELEPHONY_WEBHOOK_SECRET },
      body: JSON.stringify({ callId, extension: ext.extension, phone }),
      signal: AbortSignal.timeout(5_000),
    }).catch(() => null);
    if (!r?.ok) return { error: "provider_error" };
  }
  const deal = await prisma.crmDeal.findFirst({ where: { contactId: c.id, status: "open" }, orderBy: { updatedAt: "desc" }, select: { id: true } });
  await prisma.crmCall.create({
    data: { id: randomUUID(), provider: e.TELEPHONY_PROVIDER, providerCallId: callId, direction: "outbound", phoneHash: c.phoneHash, phoneEnc: encryptCrm(phone, `crm_call_phone:${callId}`), phoneLast4: c.phoneLast4, contactId: c.id, dealId: deal?.id ?? null, staffId: u.userId, extension: ext.extension },
  });
  return { ok: true };
}

/** Звонки для списка: свои (принял или звонил сотрудник, либо контакт его) или все с правом «все записи». */
export async function recentCalls(u: CrmUser) {
  const scope = can(u, "crm.all") ? {} : { OR: [{ staffId: u.userId }, { contactId: { in: (await prisma.crmContact.findMany({ where: ownScope(u), select: { id: true } })).map((c) => c.id) } }, { contactId: null, staffId: null }] };
  return prisma.crmCall.findMany({ where: scope, orderBy: { startedAt: "desc" }, take: 100, select: { id: true, direction: true, status: true, phoneLast4: true, contactId: true, staffId: true, startedAt: true, durationSec: true } });
}

/** Звонящие прямо сейчас (для всплывающей плашки): входящие за последние 90 секунд, свои или ничьи. */
export async function liveCalls(u: CrmUser) {
  const calls = await prisma.crmCall.findMany({
    where: { direction: "inbound", status: { in: ["ringing", "answered"] }, startedAt: { gt: new Date(Date.now() - 90_000) }, OR: [{ staffId: u.userId }, { staffId: null }] },
    orderBy: { startedAt: "desc" },
    take: 3,
    select: { id: true, status: true, phoneLast4: true, contactId: true, dealId: true },
  });
  const visible = await prisma.crmContact.findMany({ where: { id: { in: calls.map((c) => c.contactId).filter((x): x is string => !!x) }, ...ownScope(u) }, select: { id: true, name: true } });
  return calls.map((c) => {
    const contact = visible.find((v) => v.id === c.contactId);
    return { id: c.id, status: c.status, who: contact?.name ?? (c.phoneLast4 ? `+7 *** ***-${c.phoneLast4.slice(0, 2)}-${c.phoneLast4.slice(2)}` : "Скрытый номер"), contactId: contact?.id ?? null };
  });
}

/** Телефон звонка для создания контакта из пропущенного (не показывается сотруднику). */
export async function callPhone(u: CrmUser, callId: string): Promise<string | null> {
  if (!can(u, "crm.edit")) return null;
  const c = await prisma.crmCall.findUnique({ where: { id: callId }, select: { id: true, phoneEnc: true, contactId: true } });
  if (!c?.phoneEnc || c.contactId) return null;
  return decryptCrm(c.phoneEnc, `crm_call_phone:${c.id}`);
}

export async function setExtension(u: CrmUser, extension: string): Promise<{ ok: true } | { error: CrmError | "extension_taken" }> {
  if (!can(u, "crm.edit")) return { error: "forbidden" };
  const ext = extension.trim();
  if (!/^\d{2,6}$/.test(ext)) return { error: "bad_input" };
  const taken = await prisma.crmStaffPhone.findUnique({ where: { extension: ext } });
  if (taken && taken.userId !== u.userId) return { error: "extension_taken" };
  await prisma.crmStaffPhone.upsert({ where: { userId: u.userId }, create: { userId: u.userId, extension: ext }, update: { extension: ext } });
  return { ok: true };
}

/** Звонок без контакта → к только что созданному контакту (из «Создать контакт и сделку»). */
export async function linkCall(callId: string, contactId: string): Promise<void> {
  await prisma.crmCall.updateMany({ where: { id: callId, contactId: null }, data: { contactId } });
}

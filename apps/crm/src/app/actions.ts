"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { currentUser } from "@/server/auth";
import { addNote, closeDeal, createContact, createDeal, moveDeal, revealPhone } from "@/server/crm";
import { completeTask, createTask, mskMoment } from "@/server/tasks";
import { reply, setState } from "@/server/inbox";
import { callContact, callPhone, linkCall, setExtension } from "@/server/telephony";

const UUID = z.string().uuid();
const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string) : "");

async function user() {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}

const NewDeal = z.object({
  pipelineId: UUID,
  title: z.string().trim().min(2).max(200),
  amountRub: z.coerce.number().min(0).max(100_000_000).optional(),
  source: z.string().max(100).optional(),
  expectedClose: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  contactId: UUID.optional(),
  kind: z.enum(["person", "company"]).default("person"),
  name: z.string().trim().max(200).optional(),
  company: z.string().trim().max(200).optional(),
  position: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(30).optional(),
  email: z.string().trim().max(200).optional(),
  consentPd: z.boolean(),
  consentAds: z.boolean(),
  consentNote: z.string().trim().max(300).optional(),
});

/** Новая сделка: с существующим контактом или с новым (тогда нужно основание обработки данных). */
export async function createDealAction(form: FormData) {
  const u = await user();
  const pick = (k: string) => str(form, k) || undefined;
  const parsed = NewDeal.safeParse({
    pipelineId: pick("pipelineId"),
    title: pick("title"),
    amountRub: pick("amountRub"),
    source: pick("source"),
    expectedClose: pick("expectedClose"),
    contactId: pick("contactId"),
    kind: pick("kind"),
    name: pick("name"),
    company: pick("company"),
    position: pick("position"),
    city: pick("city"),
    phone: pick("phone"),
    email: pick("email"),
    consentPd: form.get("consentPd") === "on",
    consentAds: form.get("consentAds") === "on",
    consentNote: pick("consentNote"),
  });
  const back = (e: string, extra = "") => redirect(`/deals/new?pipeline=${encodeURIComponent(str(form, "pipelineId"))}&e=${e}${extra}`);
  if (!parsed.success) return back("bad_input");
  const d = parsed.data;
  const h = await headers();
  let contactId = d.contactId;
  // Контакт из пропущенного звонка: номер берём из звонка на сервере, сотруднику он не показывается
  const fromCall = str(form, "callId");
  if (!contactId && UUID.safeParse(fromCall).success) {
    const phone = await callPhone(u, fromCall);
    if (!phone) return back("not_found");
    d.phone = phone;
  }
  if (!contactId) {
    if (!d.name || d.name.length < 2) return back("bad_input");
    const c = await createContact(u, { kind: d.kind, name: d.name, company: d.company, position: d.position, city: d.city, phone: d.phone, email: d.email, source: d.source, consentPd: d.consentPd, consentAds: d.consentAds, consentNote: d.consentNote }, h);
    if ("error" in c) return back(c.error, c.existingId ? `&existing=${c.existingId}` : "");
    contactId = c.id;
    if (UUID.safeParse(fromCall).success) await linkCall(fromCall, c.id);
  }
  const r = await createDeal(u, { pipelineId: d.pipelineId, title: d.title, contactId, amountRub: d.amountRub, source: d.source, expectedClose: d.expectedClose }, h);
  if ("error" in r) return back(r.error);
  redirect(`/deals/${r.id}`);
}

export async function moveDealAction(form: FormData) {
  const u = await user();
  const id = str(form, "dealId");
  if (!UUID.safeParse(id).success) redirect("/deals");
  const r = await moveDeal(u, id, str(form, "stageId"));
  redirect(`/deals/${id}${"error" in r ? `?e=${r.error}` : ""}`);
}

export async function closeDealAction(form: FormData) {
  const u = await user();
  const id = str(form, "dealId");
  if (!UUID.safeParse(id).success) redirect("/deals");
  const result = str(form, "result") === "won" ? "won" : "lost";
  const r = await closeDeal(u, id, result, str(form, "reason") || undefined, await headers());
  redirect(`/deals/${id}${"error" in r ? `?e=${r.error}` : ""}`);
}

export async function noteAction(form: FormData) {
  const u = await user();
  const dealId = str(form, "dealId");
  const contactId = str(form, "contactId");
  const text = str(form, "text").trim();
  const back = dealId ? `/deals/${dealId}` : `/contacts/${contactId}`;
  if (!text || (!UUID.safeParse(dealId).success && !UUID.safeParse(contactId).success)) redirect(`${back}?e=bad_input`);
  const r = await addNote(u, dealId ? { dealId } : { contactId }, text);
  redirect(`${back}${"error" in r ? `?e=${r.error}` : ""}`);
}

/** Показ полного телефона: результат возвращается в форму, в журнал пишется каждый показ. */
export async function revealPhoneAction(_prev: { phone?: string; error?: string }, form: FormData): Promise<{ phone?: string; error?: string }> {
  const u = await currentUser();
  if (!u) return { error: "forbidden" };
  const id = str(form, "contactId");
  if (!UUID.safeParse(id).success) return { error: "not_found" };
  const r = await revealPhone(u, id, await headers());
  return "error" in r ? { error: r.error } : { phone: r.phone };
}

/** Новая задача из карточки сделки или контакта (или со страницы «Задачи» без привязки). */
export async function createTaskAction(form: FormData) {
  const u = await user();
  const dealId = str(form, "dealId");
  const contactId = str(form, "contactId");
  const back = dealId ? `/deals/${dealId}` : contactId ? `/contacts/${contactId}` : "/tasks";
  const title = str(form, "title").trim();
  const kind = z.enum(["call", "meeting", "email", "other"]).safeParse(str(form, "kind"));
  const dueAt = mskMoment(str(form, "date"), str(form, "time") || "10:00");
  if (title.length < 2 || !kind.success || !dueAt) redirect(`${back}?e=bad_input`);
  const r = await createTask(u, {
    title,
    kind: kind.data,
    dueAt,
    ...(UUID.safeParse(dealId).success ? { dealId } : {}),
    ...(UUID.safeParse(contactId).success ? { contactId } : {}),
    ...(UUID.safeParse(str(form, "assigneeId")).success ? { assigneeId: str(form, "assigneeId") } : {}),
  });
  redirect(`${back}${"error" in r ? `?e=${r.error}` : ""}`);
}

export async function completeTaskAction(form: FormData) {
  const u = await user();
  const id = str(form, "taskId");
  const back = str(form, "back");
  const safeBack = /^\/(tasks|deals\/[0-9a-f-]{36}|contacts\/[0-9a-f-]{36})$/.test(back) ? back : "/tasks";
  if (!UUID.safeParse(id).success) redirect(safeBack);
  const r = await completeTask(u, id);
  redirect(`${safeBack}${"error" in r ? `?e=${r.error}` : ""}`);
}

/** Ответ в обращение поддержки. */
export async function replyAction(form: FormData) {
  const u = await user();
  const id = str(form, "threadId");
  if (!UUID.safeParse(id).success) redirect("/inbox");
  const r = await reply(u, id, str(form, "text"), await headers());
  redirect(`/inbox/${id}${"error" in r ? `?e=${r.error}` : ""}`);
}

export async function inboxStateAction(form: FormData) {
  const u = await user();
  const id = str(form, "threadId");
  const action = z.enum(["take", "close", "reopen"]).safeParse(str(form, "action"));
  if (!UUID.safeParse(id).success || !action.success) redirect("/inbox");
  const r = await setState(u, id, action.data);
  redirect(`/inbox/${id}${"error" in r ? `?e=${r.error}` : ""}`);
}

/** Звонок из карточки контакта через оператора. */
export async function callAction(form: FormData) {
  const u = await user();
  const id = str(form, "contactId");
  if (!UUID.safeParse(id).success) redirect("/contacts");
  const r = await callContact(u, id);
  redirect(`/contacts/${id}?${"error" in r ? `e=${r.error}` : "called=1"}`);
}

export async function extensionAction(form: FormData) {
  const u = await user();
  const r = await setExtension(u, str(form, "extension"));
  redirect(`/calls?${"error" in r ? `e=${r.error}` : "ok=1"}`);
}

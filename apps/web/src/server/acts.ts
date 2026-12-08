import "server-only";
import { prisma, type ActStage, type Prisma } from "@gvidon/db";
import { KIT_ITEMS, sanitizeKit } from "@gvidon/shared";
import { generateOtp, hashOtp, verifyOtpHash } from "@gvidon/shared/server";
import { env } from "./env";
import { settleCompletedOrder } from "./ledger";
import { orderFor, systemMessage } from "./orders";
import { rewardInviter } from "./referral";
import { smsSender } from "./sms";

/**
 * Фото-акты (ТЗ 3, 5.5):
 *   выдача (владелец составляет → клиент подписывает кодом из SMS) → «у клиента»;
 *   сдача (клиент составляет с фото и отметкой состояния) → «на заборе»;
 *   забор (владелец составляет с решением → клиент подписывает или оспаривает;
 *   через 24 ч без ответа акт принимается автоматически) → «завершён».
 * Подписанный акт неизменяем (триггер в базе).
 */
export const MIN_ACT_PHOTOS = 2;
const CODE_TTL_MS = 30 * 60_000;
const RESEND_MS = 60_000;
const MAX_CODE_ATTEMPTS = 5;
const AUTO_ACCEPT_MS = 24 * 3_600_000;

export type ActError =
  | "not_found"
  | "forbidden"
  | "wrong_status"
  | "need_photos"
  | "cooldown"
  | "invalid_code"
  | "expired"
  | "too_many_attempts";

const codeSubject = (actId: string, phone: string) => `act:${actId}:${phone}`;

async function photos(actId: string) {
  return prisma.mediaFile.findMany({ where: { actId, status: "ready" }, orderBy: { createdAt: "asc" }, select: { id: true } });
}

type LegOrder = { bath: { ownerId: string }; trips: { leg: string; status: string; driverId: string | null }[] };

/** Кто везёт плечо: назначенный водитель портала, иначе владелец. */
export function legActor(order: LegOrder, leg: "delivery" | "pickup"): string {
  const t = order.trips.find((x) => x.leg === leg && (x.status === "assigned" || x.status === "done") && x.driverId);
  return t?.driverId ?? order.bath.ownerId;
}

/** Какие действия с актами доступны пользователю в этом заказе. */
export function actRights(order: LegOrder & { status: string; selfPickup: boolean }, userId: string) {
  const delivery = legActor(order, "delivery") === userId;
  const pickup = legActor(order, "pickup") === userId;
  return {
    transit: delivery && !order.selfPickup && order.status === "confirmed",
    handover: delivery && ["confirmed", "in_transit"].includes(order.status),
    pickup: pickup && order.status === "pickup",
  };
}

/** Владелец или водитель выехал к клиенту. */
export async function startTransit(orderId: string, userId: string): Promise<true | ActError> {
  const l = await orderFor(orderId, userId);
  if (!l || l.as === "client") return "not_found";
  if (l.order.selfPickup) return "wrong_status";
  if (legActor(l.order, "delivery") !== userId) return "forbidden";
  const r = await prisma.order.updateMany({ where: { id: orderId, status: "confirmed" }, data: { status: "in_transit" } });
  if (r.count === 0) return "wrong_status";
  await prisma.orderEvent.create({ data: { orderId, actorId: userId, type: "in_transit", fromStatus: "confirmed", toStatus: "in_transit" } });
  await systemMessage(orderId, l.as === "driver" ? "Водитель выехал к вам с баней." : "Владелец выехал к вам с баней.");
  return true;
}

export interface ActDraftInput {
  stage: ActStage;
  checks: Record<string, unknown>;
  notes: string;
  decision: "agree" | "cleaning" | "damage" | null;
}

/** Создать или обновить черновик акта своей стадии. */
export async function saveDraft(orderId: string, userId: string, input: ActDraftInput): Promise<{ id: string } | ActError> {
  const l = await orderFor(orderId, userId);
  if (!l) return "not_found";
  const { order, as } = l;
  const rights = actRights(order, userId);
  const allowed =
    (input.stage === "handover" && rights.handover) ||
    (input.stage === "return" && as === "client" && order.status === "at_client") ||
    (input.stage === "pickup" && rights.pickup);
  if (!allowed) return "forbidden";

  let checks: Prisma.InputJsonValue = {};
  if (input.stage === "handover") {
    const kit = sanitizeKit((await prisma.bath.findUnique({ where: { id: order.bathId }, select: { kit: true } }))?.kit);
    const given = (input.checks.kit ?? {}) as Record<string, unknown>;
    checks = { kit: Object.fromEntries(kit.map((k) => [k.item, given[k.item] === true])) };
  } else {
    const c = input.checks.condition;
    checks = { condition: c === "dirty" || c === "damaged" ? c : "clean" };
  }
  const decision = input.stage === "pickup" ? (input.decision ?? "agree") : null;

  const existing = await prisma.act.findUnique({ where: { orderId_stage: { orderId, stage: input.stage } } });
  if (existing) {
    if (existing.status !== "draft" || existing.authorId !== userId) return "wrong_status";
    await prisma.act.update({ where: { id: existing.id }, data: { checks, notes: input.notes || null, decision } });
    return { id: existing.id };
  }
  const act = await prisma.act.create({ data: { orderId, stage: input.stage, authorId: userId, checks, notes: input.notes || null, decision } });
  return { id: act.id };
}

async function loadAct(actId: string, userId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(actId)) return null;
  const act = await prisma.act.findUnique({ where: { id: actId } });
  if (!act) return null;
  const l = await orderFor(act.orderId, userId);
  if (!l) return null;
  return { act, ...l };
}

/** Отправить клиенту код для подписи акта выдачи или забора. */
export async function requestSignature(actId: string, userId: string): Promise<true | ActError> {
  const x = await loadAct(actId, userId);
  if (!x) return "not_found";
  const { act, order } = x;
  if (act.authorId !== userId || act.stage === "return") return "forbidden";
  if (act.status !== "draft") return "wrong_status";
  if ((await photos(act.id)).length < MIN_ACT_PHOTOS) return "need_photos";
  if (act.codeSentAt && Date.now() - act.codeSentAt.getTime() < RESEND_MS) return "cooldown";
  const code = generateOtp();
  const upd = await prisma.act.updateMany({
    where: { id: act.id, status: "draft" },
    data: { codeHash: hashOtp(env().OTP_PEPPER, codeSubject(act.id, order.client.phone), code), codeSentAt: new Date(), codeAttempts: 0 },
  });
  if (upd.count === 0) return "wrong_status";
  const what = act.stage === "handover" ? "выдачи" : "забора";
  await smsSender().send(order.client.phone, `Код подписи акта ${what} по заказу №${order.number}: ${code}. Сообщайте его, только если согласны с актом.`);
  await systemMessage(order.id, `Акт ${what} отправлен клиенту на подпись.`);
  return true;
}

async function finishSigned(act: { id: string; stage: ActStage; orderId: string; decision: string | null }, actorId: string | null, auto: boolean) {
  if (act.stage === "handover") {
    const r = await prisma.order.updateMany({ where: { id: act.orderId, status: { in: ["confirmed", "in_transit"] } }, data: { status: "at_client" } });
    if (r.count) await prisma.orderEvent.create({ data: { orderId: act.orderId, actorId, type: "handover_signed", toStatus: "at_client" } });
    await systemMessage(act.orderId, "Акт выдачи подписан. Хорошего пара!");
  } else if (act.stage === "pickup") {
    const r = await prisma.order.updateMany({ where: { id: act.orderId, status: "pickup" }, data: { status: "completed" } });
    if (r.count) {
      const o = await prisma.order.findUniqueOrThrow({ where: { id: act.orderId }, select: { bathId: true, bath: { select: { cleaningFee: true } } } });
      await prisma.$transaction([
        prisma.orderEvent.create({ data: { orderId: act.orderId, actorId, type: auto ? "pickup_auto_accepted" : "pickup_signed", toStatus: "returned" } }),
        prisma.orderEvent.create({ data: { orderId: act.orderId, actorId, type: "completed", toStatus: "completed" } }),
        prisma.bath.update({ where: { id: o.bathId }, data: { steamCount: { increment: 1 } } }),
      ]);
      await settleCompletedOrder(act.orderId);
      await rewardInviter(act.orderId);
      // Залог: уборка — удерживаем сумму владельца за уборку; повреждения — ждём решения по спору
      const { returnDeposit } = await import("./pay/flow");
      const back = await returnDeposit(act.orderId, act.decision === "cleaning" ? (o.bath.cleaningFee ?? 0) : 0, act.decision === "damage").catch((e: unknown) => {
        console.error("deposit", e);
        return null;
      });
      if (back !== null && back > 0) await systemMessage(act.orderId, `Залог возвращён: ${(back / 100).toLocaleString("ru-RU")} ₽ — деньги придут на карту в течение суток.`);
    }
    await systemMessage(act.orderId, auto ? "Акт забора принят автоматически (24 ч без ответа). Заказ завершён." : "Акт забора подписан. Заказ завершён — будем рады отзыву!");
  }
}

/** Подпись акта клиентом кодом из SMS. */
export async function signAct(actId: string, userId: string, code: string): Promise<true | ActError> {
  const x = await loadAct(actId, userId);
  if (!x) return "not_found";
  const { act, order, as } = x;
  if (as !== "client" || act.stage === "return") return "forbidden";
  if (act.status !== "draft" || !act.codeHash || !act.codeSentAt) return "wrong_status";
  if (act.codeAttempts >= MAX_CODE_ATTEMPTS) return "too_many_attempts";
  if (Date.now() - act.codeSentAt.getTime() > CODE_TTL_MS) return "expired";
  const bumped = await prisma.act.updateMany({ where: { id: act.id, status: "draft", codeAttempts: { lt: MAX_CODE_ATTEMPTS } }, data: { codeAttempts: { increment: 1 } } });
  if (bumped.count === 0) return "too_many_attempts";
  if (!verifyOtpHash(env().OTP_PEPPER, codeSubject(act.id, order.client.phone), code, act.codeHash)) return "invalid_code";
  const signed = await prisma.act.updateMany({ where: { id: act.id, status: "draft" }, data: { status: "signed", signedAt: new Date(), signedById: userId, codeHash: null } });
  if (signed.count === 0) return "wrong_status";
  await finishSigned(act, userId, false);
  return true;
}

/** Клиент сдаёт баню: акт сдачи с фото и отметкой состояния подписывается им самим. */
export async function submitReturn(actId: string, userId: string): Promise<true | ActError> {
  const x = await loadAct(actId, userId);
  if (!x) return "not_found";
  const { act, as } = x;
  if (as !== "client" || act.stage !== "return" || act.authorId !== userId) return "forbidden";
  if (act.status !== "draft") return "wrong_status";
  if ((await photos(act.id)).length < MIN_ACT_PHOTOS) return "need_photos";
  const signed = await prisma.act.updateMany({ where: { id: act.id, status: "draft" }, data: { status: "signed", signedAt: new Date(), signedById: userId } });
  if (signed.count === 0) return "wrong_status";
  const r = await prisma.order.updateMany({ where: { id: act.orderId, status: "at_client" }, data: { status: "pickup" } });
  if (r.count) await prisma.orderEvent.create({ data: { orderId: act.orderId, actorId: userId, type: "returned_by_client", toStatus: "pickup" } });
  await systemMessage(act.orderId, "Клиент сдал баню. Владелец составит акт забора.");
  return true;
}

/** Клиент не согласен с актом забора — спор решает платформа по фото. */
export async function disputeAct(actId: string, userId: string, reason: string): Promise<true | ActError> {
  const x = await loadAct(actId, userId);
  if (!x) return "not_found";
  const { act, as } = x;
  if (as !== "client" || act.stage !== "pickup") return "forbidden";
  const r = await prisma.act.updateMany({ where: { id: act.id, status: "draft" }, data: { status: "disputed", notes: [act.notes, `Спор клиента: ${reason}`].filter(Boolean).join("\n") } });
  if (r.count === 0) return "wrong_status";
  await prisma.orderEvent.create({ data: { orderId: act.orderId, actorId: userId, type: "pickup_disputed", data: { reason } } });
  await systemMessage(act.orderId, "Клиент оспорил акт забора. Спор рассмотрит поддержка по фото актов.");
  return true;
}

/** Акт забора без ответа клиента 24 ч после отправки кода — принимается (ТЗ 10). */
export async function autoAcceptPickups(): Promise<number> {
  const due = await prisma.act.findMany({
    where: { stage: "pickup", status: "draft", codeSentAt: { lt: new Date(Date.now() - AUTO_ACCEPT_MS) } },
    select: { id: true, stage: true, orderId: true, decision: true },
    take: 100,
  });
  let n = 0;
  for (const a of due) {
    const r = await prisma.act.updateMany({ where: { id: a.id, status: "draft" }, data: { status: "signed", signedAt: new Date(), autoAccepted: true, codeHash: null } });
    if (r.count === 0) continue;
    n++;
    await finishSigned(a, null, true);
  }
  return n;
}

export interface ActView {
  id: string;
  stage: ActStage;
  status: string;
  mine: boolean;
  notes: string | null;
  decision: string | null;
  kit: { item: string; label: string; ok: boolean }[];
  condition: string | null;
  photos: string[];
  codeSent: boolean;
  signedAt: string | null;
  autoAccepted: boolean;
}

export async function actsFor(orderId: string, userId: string): Promise<ActView[]> {
  const acts = await prisma.act.findMany({ where: { orderId }, orderBy: { createdAt: "asc" }, include: { media: { where: { status: "ready" }, select: { id: true }, orderBy: { createdAt: "asc" } } } });
  return acts.map((a) => {
    const checks = (a.checks ?? {}) as { kit?: Record<string, boolean>; condition?: string };
    return {
      id: a.id,
      stage: a.stage,
      status: a.status,
      mine: a.authorId === userId,
      notes: a.notes,
      decision: a.decision,
      kit: Object.entries(checks.kit ?? {}).map(([item, ok]) => ({ item, label: (KIT_ITEMS as Record<string, string>)[item] ?? (item.startsWith("custom-") ? "Своя позиция" : item), ok })),
      condition: checks.condition ?? null,
      photos: a.media.map((m) => `/api/media/${m.id}`),
      codeSent: a.codeSentAt !== null,
      signedAt: a.signedAt?.toISOString() ?? null,
      autoAccepted: a.autoAccepted,
    };
  });
}

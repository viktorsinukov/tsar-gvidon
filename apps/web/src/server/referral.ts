import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@gvidon/db";
import { DEFAULT_SETTINGS, decideAttach, inviterKind } from "@gvidon/shared";
import { env } from "./env";
import { writeEntries } from "./ledger";

/**
 * Реферальная программа (ТЗ 9). Метка перехода — подписанная cookie на 30 дней:
 * код пригласившего и время перехода нельзя подделать.
 */
export const REF_COOKIE = "gv_ref";

function sign(value: string): string {
  return createHmac("sha256", env().SESSION_SECRET).update(`ref:${value}`).digest("base64url").slice(0, 32);
}

/** Подпись для меток в cookie (реферальной и рекламной): значение нельзя подделать. */
export function signedCookieValue(purpose: string, code: string, at: Date): string {
  const v = `${code}.${at.getTime()}`;
  return `${v}.${createHmac("sha256", env().SESSION_SECRET).update(`${purpose}:${v}`).digest("base64url").slice(0, 32)}`;
}

export function parseSignedCookie(purpose: string, raw: string | undefined): { code: string; at: Date } | null {
  if (!raw || raw.length > 100) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [code, ts, sig] = parts as [string, string, string];
  const expected = Buffer.from(createHmac("sha256", env().SESSION_SECRET).update(`${purpose}:${code}.${ts}`).digest("base64url").slice(0, 32));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const at = new Date(Number(ts));
  return Number.isNaN(at.getTime()) ? null : { code, at };
}

export function refCookieValue(code: string, at: Date): string {
  const v = `${code}.${at.getTime()}`;
  return `${v}.${sign(v)}`;
}

export function parseRefCookie(raw: string | undefined): { code: string; at: Date } | null {
  if (!raw || raw.length > 100) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [code, ts, sig] = parts as [string, string, string];
  const expected = Buffer.from(sign(`${code}.${ts}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const at = new Date(Number(ts));
  return Number.isNaN(at.getTime()) ? null : { code, at };
}

/**
 * При регистрации: привязать к пригласившему по метке. Приглашённый бонус не получает (с 11.12.2026) —
 * 1 000 ₽ получит пригласивший после первого завершённого заказа (rewardInviter).
 * Вызывается только для новых пользователей — уже зарегистрированных не засчитываем.
 */
export async function attachReferral(newUserId: string): Promise<boolean> {
  const jar = await cookies();
  const ref = parseRefCookie(jar.get(REF_COOKIE)?.value);
  jar.delete(REF_COOKIE);
  if (!ref) return false;
  const inviter = await prisma.user.findUnique({ where: { referralCode: ref.code }, select: { id: true, status: true } });
  const decision = decideAttach({ inviterId: inviter && inviter.status === "active" ? inviter.id : null, newUserId, visitedAt: ref.at, now: new Date() });
  if (!decision.attach || !inviter) return false;
  const attached = await prisma.user.updateMany({ where: { id: newUserId, referredById: null }, data: { referredById: inviter.id } });
  return attached.count > 0;
}

/** Первый завершённый заказ приглашённого → пригласившему 1 000 ₽ (клиенту — бонусы, партнёру — к выплате). */
export async function rewardInviter(orderId: string) {
  const o = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true, clientId: true, client: { select: { referredById: true } } } });
  if (!o || o.status !== "completed" || !o.client.referredById) return;
  const completed = await prisma.order.count({ where: { clientId: o.clientId, status: "completed" } });
  if (completed !== 1) return;
  const inviter = await prisma.user.findUnique({ where: { id: o.client.referredById }, select: { id: true, status: true, roles: { select: { role: true } } } });
  if (!inviter || inviter.status !== "active") return;
  const key = `ref_inviter:${o.clientId}`;
  if (inviterKind(inviter.roles.map((r) => r.role)) === "partner") {
    await writeEntries(inviter.id, orderId, [{ kind: "referral", amount: DEFAULT_SETTINGS.referral.inviterReward, key }]);
  } else {
    await prisma.bonusTx.createMany({ data: [{ userId: inviter.id, amount: DEFAULT_SETTINGS.referral.inviterReward, kind: "referral_inviter", orderId, idempotencyKey: key }], skipDuplicates: true });
  }
}

export async function bonusBalance(userId: string): Promise<number> {
  const r = await prisma.bonusTx.aggregate({ where: { userId }, _sum: { amount: true } });
  return r._sum.amount ?? 0;
}

/** Воронка и таблица приглашённых для экрана «Пригласи друга». */
export async function referralStats(userId: string) {
  const [visits, invited, bonusEarned, ledgerEarned] = await Promise.all([
    prisma.referralVisit.count({ where: { inviterId: userId } }),
    prisma.user.findMany({
      where: { referredById: userId },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, phone: true, name: true, createdAt: true, ordersAsClient: { where: { status: { not: "breached" } }, orderBy: { createdAt: "asc" }, select: { id: true, status: true, deliveryAt: true, orderTotal: true }, take: 3 } },
    }),
    prisma.bonusTx.aggregate({ where: { userId, kind: "referral_inviter" }, _sum: { amount: true } }),
    prisma.ledgerEntry.aggregate({ where: { recipientId: userId, kind: "referral" }, _sum: { amount: true } }),
  ]);
  const done = (u: (typeof invited)[number]) => u.ordersAsClient.find((o) => o.status === "completed");
  const ordered = invited.filter((u) => done(u)).length;
  const inProgress = invited.filter((u) => !done(u) && u.ordersAsClient.some((o) => o.status !== "cancelled")).length;
  const earned = (bonusEarned._sum.amount ?? 0) + Number(ledgerEarned._sum.amount ?? 0n);
  return {
    visits,
    registered: invited.length,
    ordered,
    earned,
    pending: (invited.length - ordered) * DEFAULT_SETTINGS.referral.inviterReward,
    inProgress,
    invited: invited.map((u) => {
      const d = done(u);
      const open = u.ordersAsClient.find((o) => o.status !== "cancelled" && o.status !== "completed");
      const cancelled = !d && !open && u.ordersAsClient.some((o) => o.status === "cancelled");
      return {
        phone: u.phone,
        name: u.name,
        at: u.createdAt.toISOString(),
        ordered: Boolean(d),
        state: d ? ("done" as const) : open ? ("open" as const) : cancelled ? ("cancelled" as const) : ("none" as const),
        orderAt: (d ?? open)?.deliveryAt.toISOString() ?? null,
        orderTotal: d?.orderTotal ?? null,
      };
    }),
  };
}

/** Реферальная ссылка и QR (SVG для печати, PNG для картинок в соцсети). */
export async function referralAssets(userId: string) {
  const QRCode = (await import("qrcode")).default;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { referralCode: true } });
  const url = `${process.env.APP_ORIGIN ?? "http://localhost:3000"}/r/${user.referralCode}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#15263b", light: "#ffffff" } });
  const png = await QRCode.toDataURL(url, { margin: 1, width: 720, errorCorrectionLevel: "M", color: { dark: "#15263b", light: "#ffffff" } });
  return { url, qrSvg: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`, qrPng: png };
}

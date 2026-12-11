import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@gvidon/db";
import { DEFAULT_SETTINGS, welcomeBonusTo } from "@gvidon/shared";
import { parseSignedCookie, signedCookieValue } from "./referral";

/**
 * Рекламные ссылки /a/<code> (решение Виктора 11.12.2026): клиент, который зарегистрировался по такой ссылке
 * и которого никто не пригласил, получает 1 000 ₽ на бонусный счёт. На одного нового клиента — не больше 1 000 ₽:
 * если он пришёл и по приглашению, бонус получит только пригласивший. Те же правила проверяет база (bonus_txs_guard).
 */
export const AD_COOKIE = "gv_ad";
const PURPOSE = "ad";

export const AD_CODE = /^[a-z0-9]{8}$/;

export function adCookieValue(code: string, at: Date): string {
  return signedCookieValue(PURPOSE, code, at);
}

/** При регистрации: если пришёл по активной рекламной ссылке и его никто не пригласил — 1 000 ₽. */
export async function attachAd(newUserId: string): Promise<boolean> {
  const jar = await cookies();
  const mark = parseSignedCookie(PURPOSE, jar.get(AD_COOKIE)?.value);
  jar.delete(AD_COOKIE);
  if (!mark || !AD_CODE.test(mark.code)) return false;
  if (Date.now() - mark.at.getTime() > DEFAULT_SETTINGS.ads.attributionDays * 86_400_000) return false;
  const campaign = await prisma.adCampaign.findUnique({ where: { code: mark.code }, select: { id: true, active: true } });
  const me = await prisma.user.findUnique({ where: { id: newUserId }, select: { referredById: true } });
  if (welcomeBonusTo({ referred: Boolean(me?.referredById), adCampaignActive: Boolean(campaign?.active) }) !== "client" || !campaign) return false;
  const attached = await prisma.user.updateMany({ where: { id: newUserId, referredById: null, adCampaignId: null }, data: { adCampaignId: campaign.id } });
  if (attached.count === 0) return false;
  await prisma.bonusTx.createMany({
    data: [{ userId: newUserId, amount: DEFAULT_SETTINGS.ads.welcomeBonus, kind: "ad_welcome", idempotencyKey: `ad_welcome:${newUserId}` }],
    skipDuplicates: true,
  });
  return true;
}

/** Ссылки для админки: сколько зарегистрировалось и сколько начислено. */
export async function listCampaigns() {
  const rows = await prisma.adCampaign.findMany({ orderBy: { createdAt: "desc" }, take: 200, select: { id: true, code: true, title: true, active: true, createdAt: true, _count: { select: { users: true } } } });
  return rows.map((r) => ({ ...r, registered: r._count.users, bonus: r._count.users * DEFAULT_SETTINGS.ads.welcomeBonus }));
}

export async function createCampaign(staffId: string, title: string) {
  for (let i = 0; i < 5; i++) {
    const code = Array.from(randomBytes(8), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
    const exists = await prisma.adCampaign.findUnique({ where: { code }, select: { id: true } });
    if (!exists) return prisma.adCampaign.create({ data: { code, title, createdBy: staffId }, select: { id: true, code: true } });
  }
  throw new Error("ad code collision");
}

export async function setCampaignActive(id: string, active: boolean): Promise<boolean> {
  const r = await prisma.adCampaign.updateMany({ where: { id }, data: { active } });
  return r.count > 0;
}

/**
 * Реферальная программа (ТЗ 9).
 * Новому клиенту — 1 000 ₽ на первый заказ сразу после регистрации по ссылке.
 * Пригласившему — 1 000 ₽, когда первый заказ приглашённого завершён:
 * клиенту — на бонусный баланс (без вывода), партнёру (владелец, водитель, банщик) — к выплатам.
 */
import { DEFAULT_SETTINGS, type PlatformSettings } from "../settings";

export type InviterKind = "client" | "partner";

export interface ReferralDecision {
  attach: boolean;
  reason?: "self" | "unknown_code" | "expired";
}

/** Можно ли привязать нового пользователя к пригласившему. */
export function decideAttach(
  p: { inviterId: string | null; newUserId: string; visitedAt: Date | null; now: Date },
  s: PlatformSettings = DEFAULT_SETTINGS,
): ReferralDecision {
  if (!p.inviterId) return { attach: false, reason: "unknown_code" };
  if (p.inviterId === p.newUserId) return { attach: false, reason: "self" };
  if (!p.visitedAt || p.now.getTime() - p.visitedAt.getTime() > s.referral.attributionDays * 86_400_000) return { attach: false, reason: "expired" };
  return { attach: true };
}

export function inviterKind(roles: readonly string[]): InviterKind {
  return roles.some((r) => r === "owner" || r === "driver" || r === "bather") ? "partner" : "client";
}

/** Ссылки «Поделиться» для экрана приглашений. */
/**
 * Кому положен бонус за нового клиента (решение Виктора 11.12.2026): не больше 1 000 ₽ на клиента.
 * Пришёл по приглашению — 1 000 ₽ только пригласившему, после первого завершённого заказа, сам клиент — ничего.
 * Пришёл по активной рекламной ссылке и его никто не пригласил — 1 000 ₽ клиенту при регистрации.
 */
export function welcomeBonusTo(x: { referred: boolean; adCampaignActive: boolean }): "inviter" | "client" | null {
  if (x.referred) return "inviter";
  if (x.adCampaignActive) return "client";
  return null;
}

export function shareLinks(url: string, text = "Аренда мобильной бани с доставкой — рекомендую:") {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(`${text} ${url}`);
  return {
    telegram: `https://t.me/share/url?url=${u}&text=${encodeURIComponent(text)}`,
    whatsapp: `https://wa.me/?text=${t}`,
    vk: `https://vk.com/share.php?url=${u}`,
    sms: `sms:?&body=${t}`,
  };
}

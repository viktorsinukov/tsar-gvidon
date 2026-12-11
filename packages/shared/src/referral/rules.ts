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

/** Метки рекламных систем, которые рекламная ссылка передаёт дальше: UTM, клик Директа, метки Метрики. */
const AD_PARAM = /^(utm_(source|medium|campaign|content|term)|yclid|ym_[a-z_]{1,30})$/;
/** Куда может вести рекламная ссылка: только страница нашего сайта, без схемы и чужого домена. */
const AD_PATH = /^\/(?!\/)[a-z0-9\-/]{0,80}$/;

/**
 * Рекламная ссылка /a/CODE?to=/korporativy&utm_source=yandex: куда отправить посетителя.
 * Страница — только своя (иначе главная), метки — только известные (UTM, yclid, ym_*), всё остальное отбрасываем.
 */
export function adLanding(query: URLSearchParams): string {
  const to = query.get("to") ?? "/";
  const path = AD_PATH.test(to) ? to : "/";
  const out = new URLSearchParams({ ad: "1" });
  for (const [k, v] of query) if (AD_PARAM.test(k) && v.length <= 200 && !out.has(k)) out.append(k, v);
  return `${path}?${out.toString()}`;
}

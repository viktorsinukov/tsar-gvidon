import "server-only";
import { prisma } from "@gvidon/db";
import { maskPhone } from "@gvidon/shared";
import type { CabNavItem } from "@/components/cabinet/CabinetShell";

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}

/** Разделы кабинета клиента по прототипам 7.x — со счётчиками. */
export async function clientNav(userId: string): Promise<{ who: string; nav: CabNavItem[] }> {
  const [user, active, certs, offers, chats] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { name: true, phone: true } }),
    prisma.order.findFirst({ where: { clientId: userId, status: { in: ["awaiting_payment", "awaiting_confirmation", "confirmed", "in_transit", "at_client", "pickup", "returned"] } }, orderBy: { deliveryAt: "asc" }, select: { id: true, number: true } }),
    prisma.giftCertificate.count({ where: { recipientUserId: userId, status: "active", balance: { gt: 0 } } }),
    prisma.batherOffer.count({ where: { status: "pending", request: { clientId: userId, status: "open" } } }),
    prisma.chatThread.count({ where: { members: { some: { userId, role: "client" } } } }),
  ]);
  const requests = await prisma.batherRequest.count({ where: { clientId: userId } });
  const phone = user?.phone && !user.phone.startsWith("deleted:") ? maskPhone(user.phone) : "";
  return {
    who: [user?.name, phone].filter(Boolean).join(" · "),
    nav: [
      { href: "/account/orders", label: "Мои заказы" },
      ...(active ? [{ href: `/account/orders/${active.id}`, label: `Заказ ${active.number}` }] : []),
      ...(requests ? [{ href: "/account/bather", label: offers ? `Банщик · ${offers} ${plural(offers, "предложение", "предложения", "предложений")}` : "Банщик" }] : []),
      { href: "/account/chats", label: "Чаты", count: chats },
      { href: "/account/certificates", label: "Сертификаты", count: certs },
      { href: "/account/referral", label: "🎁 Пригласи друга" },
      { href: "/account", label: "Бонусы и профиль" },
    ],
  };
}

export const CLIENT_BOTTOM = [
  { href: "/search", label: "Найти ещё баню", accent: true },
  { href: "/account/chats?support=1", label: "Поддержка 24/7" },
];

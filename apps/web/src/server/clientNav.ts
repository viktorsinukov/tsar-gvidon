import "server-only";
import { prisma } from "@gvidon/db";
import { maskPhone } from "@gvidon/shared";
import type { CabNavItem } from "@/components/cabinet/CabinetShell";

/** Разделы кабинета клиента по прототипам 7.x — со счётчиками. */
export async function clientNav(userId: string): Promise<{ who: string; nav: CabNavItem[] }> {
  const [user, active, certs] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { name: true, phone: true } }),
    prisma.order.findFirst({ where: { clientId: userId, status: { in: ["awaiting_confirmation", "confirmed", "in_transit", "at_client", "pickup", "returned"] } }, orderBy: { deliveryAt: "asc" }, select: { id: true, number: true } }),
    prisma.giftCertificate.count({ where: { recipientUserId: userId, status: "active", balance: { gt: 0 } } }),
  ]);
  const phone = user?.phone && !user.phone.startsWith("deleted:") ? maskPhone(user.phone) : "";
  return {
    who: [user?.name, phone].filter(Boolean).join(" · "),
    nav: [
      { href: "/account/orders", label: "Мои заказы" },
      ...(active ? [{ href: `/account/orders/${active.id}`, label: `Заказ ${active.number}` }] : []),
      { href: "/account/certificates", label: "Сертификаты", count: certs },
      { href: "/account/referral", label: "🎁 Пригласи друга" },
      { href: "/account", label: "Бонусы и профиль" },
    ],
  };
}

export const CLIENT_BOTTOM = [
  { href: "/search", label: "Найти ещё баню", accent: true },
  { href: "/kontakty", label: "Поддержка" },
];

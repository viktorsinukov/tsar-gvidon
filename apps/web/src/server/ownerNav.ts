import "server-only";
import { prisma } from "@gvidon/db";
import { maskPhone } from "@gvidon/shared";
import type { CabNavItem } from "@/components/cabinet/CabinetShell";

/** Разделы кабинета владельца по прототипам 5.x — со счётчиками бань и новых заявок. */
export async function ownerNav(userId: string): Promise<{ who: string; nav: CabNavItem[] }> {
  const [user, baths, fresh] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { name: true, phone: true } }),
    prisma.bath.count({ where: { ownerId: userId } }),
    prisma.order.count({ where: { bath: { ownerId: userId }, status: "awaiting_confirmation" } }),
  ]);
  const phone = user?.phone && !user.phone.startsWith("deleted:") ? maskPhone(user.phone) : "";
  return {
    who: [user?.name, phone].filter(Boolean).join(" · "),
    nav: [
      { href: "/owner", label: "Сводка" },
      { href: "/owner/baths", label: "Мои бани", count: baths },
      { href: "/owner/calendar", label: "Календарь" },
      { href: "/owner/orders", label: "Заявки", count: fresh, testId: "nav-orders" },
      { href: "/owner/delivery", label: "Доставки и маршруты" },
      { href: "/owner/payouts", label: "Выплаты" },
      { href: "/owner/reviews", label: "Отзывы" },
      { href: "/owner/services", label: "Платные услуги" },
      { href: "/owner/brand", label: "★ Фирменные допы" },
      { href: "/owner/chats", label: "Чаты" },
      { href: "/owner/referral", label: "🎁 Рефералы" },
    ],
  };
}

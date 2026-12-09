import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { TelegramCard } from "@/components/owner/TelegramCard";
import { staffState } from "@/server/staff";
import { telegramEnabled } from "@/server/telegram";

export const metadata: Metadata = { title: "Админка" };

export default async function AdminHome() {
  const [users, baths, orders, pending] = await Promise.all([
    prisma.user.count({ where: { status: "active" } }),
    prisma.bath.count({ where: { status: "published" } }),
    prisma.order.count(),
    prisma.bath.count({ where: { status: "moderation" } }),
  ]);
  const st = await staffState();
  const linked = st.kind === "ok" ? (await prisma.telegramChat.count({ where: { userId: st.session.userId } })) > 0 : false;
  const cards = [
    { label: "Пользователей", value: users },
    { label: "Бань в каталоге", value: baths },
    { label: "Заказов всего", value: orders },
    { label: "Ждут модерации", value: pending },
  ];
  return (
    <>
      <h1 className="font-display mb-6 text-3xl text-navy">Сводка</h1>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl bg-paper p-4">
            <p className="text-sm text-ink/70">{c.label}</p>
            <p className="text-3xl font-semibold text-navy" data-testid={`metric-${c.label}`}>
              {c.value}
            </p>
          </div>
        ))}
      </div>
      <TelegramCard linked={linked} enabled={telegramEnabled()} endpoint="/api/admin/telegram" staff />
    </>
  );
}

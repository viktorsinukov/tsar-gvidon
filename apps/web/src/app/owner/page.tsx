import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@gvidon/db";
import { requireOwner } from "@/server/owner";
import { STATUS_LABELS } from "@/components/ui";
import { TelegramCard } from "@/components/owner/TelegramCard";
import { telegramEnabled } from "@/server/telegram";

export const metadata: Metadata = { title: "Кабинет владельца" };

export default async function OwnerHome() {
  const owner = await requireOwner();
  if (!owner) return null;
  const groups = await prisma.bath.groupBy({ by: ["status"], where: { ownerId: owner.session.userId }, _count: true });
  const count = (s: string) => groups.find((g) => g.status === s)?._count ?? 0;
  const total = groups.reduce((a, g) => a + g._count, 0);
  const tgLinked = (await prisma.telegramChat.count({ where: { userId: owner.session.userId } })) > 0;
  return (
    <>
      <h1 className="font-display mb-6 text-3xl text-navy">Сводка</h1>
      {total === 0 ? (
        <div className="rounded-2xl bg-paper p-6">
          <h2 className="mb-2 text-xl font-semibold text-navy">Добавьте первую баню</h2>
          <p className="mb-4 text-ink/70">Четыре шага: основное и цены, что внутри, комплект, правила и доставка. Затем — модерация и публикация.</p>
          <Link href="/owner/baths" className="btn inline-flex items-center rounded-full bg-navy px-5 font-medium text-paper">
            Перейти к баням
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {["published", "moderation", "draft", "rejected"].map((s) => (
            <Link key={s} href="/owner/baths" className="rounded-xl bg-paper p-4">
              <p className="text-sm text-ink/60">{STATUS_LABELS[s]}</p>
              <p className="text-3xl font-semibold text-navy">{count(s)}</p>
            </Link>
          ))}
        </div>
      )}
      <TelegramCard linked={tgLinked} enabled={telegramEnabled()} />
    </>
  );
}

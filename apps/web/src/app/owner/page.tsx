import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@gvidon/db";
import { requireOwner } from "@/server/owner";
import { STATUS_LABELS } from "@/components/ui";
import { TelegramCard } from "@/components/owner/TelegramCard";
import { telegramEnabled } from "@/server/telegram";
import { ownerSummary } from "@/server/ownerSummary";
import { STATUS_TEXT } from "@/server/orders";
import { Countdown } from "@/components/orders/Countdown";
import { dt, rub } from "@/lib/format";

export const metadata: Metadata = { title: "Кабинет владельца" };

export default async function OwnerHome() {
  const owner = await requireOwner();
  if (!owner) return null;
  const groups = await prisma.bath.groupBy({ by: ["status"], where: { ownerId: owner.session.userId }, _count: true });
  const count = (s: string) => groups.find((g) => g.status === s)?._count ?? 0;
  const total = groups.reduce((a, g) => a + g._count, 0);
  const tgLinked = (await prisma.telegramChat.count({ where: { userId: owner.session.userId } })) > 0;
  const sum = total > 0 ? await ownerSummary(owner.session.userId) : null;
  const day = (d: Date) => d.toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "long" });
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
      {sum && (
        <>
          {sum.awaiting.length > 0 && (
            <section className="mt-6 flex flex-col gap-2 rounded-2xl border-2 border-gold bg-amber-50 p-4" data-testid="awaiting">
              <h2 className="font-semibold text-navy">Ждут подтверждения</h2>
              {sum.awaiting.map((o) => (
                <Link key={o.id} href={`/owner/orders/${o.id}`} className="flex flex-wrap items-center gap-3 text-sm">
                  <b>№{o.number}</b>
                  <span>{o.bath.title}</span>
                  <span>{dt(o.deliveryAt.toISOString())}</span>
                  <span>{rub(o.orderTotal)}</span>
                  <Countdown until={o.confirmBy.toISOString()} label="осталось" />
                </Link>
              ))}
            </section>
          )}
          <div className="mt-6 grid gap-4 md:grid-cols-3" data-testid="owner-kpi">
            <Link href="/owner/payouts" className="rounded-xl bg-paper p-4">
              <p className="text-sm text-ink/60">
                Итог периода {day(sum.period.start)} — {day(new Date(sum.period.end.getTime() - 1))}
              </p>
              <p className="text-3xl font-semibold text-navy" data-testid="kpi-period">
                {rub(sum.period.total)}
              </p>
              <p className="text-xs text-ink/60">начислено {rub(sum.period.accrued)}</p>
            </Link>
            <Link href="/owner/calendar" className="rounded-xl bg-paper p-4">
              <p className="text-sm text-ink/60">Загрузка на 30 дней</p>
              <p className="text-3xl font-semibold text-navy" data-testid="kpi-load">
                {sum.load} %
              </p>
            </Link>
            <Link href="/owner/reviews" className="rounded-xl bg-paper p-4">
              <p className="text-sm text-ink/60">Рейтинг</p>
              <p className="text-3xl font-semibold text-navy">{sum.rating ? `★ ${sum.rating.toLocaleString("ru-RU")}` : "—"}</p>
              <p className="text-xs text-ink/60">отзывов: {sum.reviewCount}</p>
            </Link>
          </div>
          <section className="mt-6" data-testid="upcoming">
            <h2 className="mb-2 font-semibold text-navy">Ближайшие заказы</h2>
            {sum.upcoming.length === 0 ? (
              <p className="text-sm text-ink/60">Подтверждённых заказов пока нет.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {sum.upcoming.map((o) => (
                  <li key={o.id}>
                    <Link href={`/owner/orders/${o.id}`} className="flex flex-wrap gap-3 rounded-lg border border-navy/10 bg-white px-3 py-2 text-sm">
                      <b>№{o.number}</b>
                      <span>{o.bath.title}</span>
                      <span>
                        {dt(o.deliveryAt.toISOString())} — {dt(o.pickupAt.toISOString())}
                      </span>
                      <span className="ml-auto rounded-full bg-paper px-2 text-xs">{STATUS_TEXT[o.status]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      <TelegramCard linked={tgLinked} enabled={telegramEnabled()} />
    </>
  );
}

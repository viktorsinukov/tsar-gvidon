import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@gvidon/db";
import { requireOwner } from "@/server/owner";
import { STATUS_TEXT, sweepExpired } from "@/server/orders";
import { Countdown } from "@/components/orders/Countdown";
import { dt, rub } from "@/lib/format";

export const metadata: Metadata = { title: "Заявки" };

export default async function OwnerOrders() {
  const owner = await requireOwner();
  if (!owner) return null;
  await sweepExpired();
  const orders = await prisma.order.findMany({
    where: { bath: { ownerId: owner.session.userId } },
    orderBy: [{ createdAt: "desc" }],
    take: 200,
    select: { id: true, number: true, status: true, deliveryAt: true, pickupAt: true, confirmBy: true, orderTotal: true, bath: { select: { title: true } } },
  });
  const fresh = orders.filter((o) => o.status === "awaiting_confirmation");
  const rest = orders.filter((o) => o.status !== "awaiting_confirmation");
  return (
    <>
      <h1 className="font-display mb-6 text-3xl text-navy">Заявки</h1>
      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold text-navy">Новые — подтвердите за 10 минут</h2>
        {fresh.length === 0 ? (
          <p className="text-ink/70">Новых заявок нет.</p>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="new-orders">
            {fresh.map((o) => (
              <li key={o.id}>
                <Link href={`/owner/orders/${o.id}`} className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-4">
                  <span className="font-semibold text-navy">
                    №{o.number} · {o.bath.title}
                  </span>
                  <span className="text-sm">
                    {dt(o.deliveryAt)} → {dt(o.pickupAt)}
                  </span>
                  <span className="font-medium">{rub(o.orderTotal)}</span>
                  <span className="ml-auto text-sm">
                    <Countdown until={o.confirmBy.toISOString()} label="осталось" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2 className="mb-3 text-lg font-semibold text-navy">Все заказы</h2>
        <ul className="flex flex-col gap-2" data-testid="all-orders">
          {rest.map((o) => (
            <li key={o.id}>
              <Link href={`/owner/orders/${o.id}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-navy/10 bg-white p-3 text-sm">
                <span className="font-medium text-navy">
                  №{o.number} · {o.bath.title}
                </span>
                <span>{dt(o.deliveryAt)}</span>
                <span>{STATUS_TEXT[o.status]}</span>
                <span className="ml-auto">{rub(o.orderTotal)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

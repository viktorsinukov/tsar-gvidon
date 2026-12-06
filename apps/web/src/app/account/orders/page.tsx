import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { STATUS_TEXT, sweepExpired } from "@/server/orders";
import { currentSession } from "@/server/session";
import { dt, rub } from "@/lib/format";

export const metadata: Metadata = { title: "Мои заказы" };
export const dynamic = "force-dynamic";

export default async function MyOrders() {
  const s = await currentSession();
  if (!s) redirect("/login?next=/account/orders");
  await sweepExpired();
  const orders = await prisma.order.findMany({
    where: { clientId: s.userId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, number: true, status: true, deliveryAt: true, orderTotal: true, bath: { select: { title: true } } },
  });
  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-display text-3xl text-navy">Мои заказы</h1>
        <Link href="/account" className="text-sm text-navy underline">
          Профиль
        </Link>
      </div>
      {orders.length === 0 ? (
        <p className="text-ink/70">
          Заказов пока нет. <Link href="/" className="text-navy underline">Найти баню</Link>
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="my-orders">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/account/orders/${o.id}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-navy/10 bg-white p-4 hover:border-navy/30">
                <span className="font-semibold text-navy">
                  №{o.number} · {o.bath.title}
                </span>
                <span className="text-sm text-ink/60">{dt(o.deliveryAt)}</span>
                <span className="text-sm">{STATUS_TEXT[o.status]}</span>
                <span className="ml-auto font-medium">{rub(o.orderTotal)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

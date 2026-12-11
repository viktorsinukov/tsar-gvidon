import type { Metadata } from "next";
import { prisma, type OrderStatus } from "@gvidon/db";
import { STATUS_TEXT, sweepExpired } from "@/server/orders";
import { dt, rub } from "@/lib/format";
import { guardPage } from "@/server/staff";

export const metadata: Metadata = { title: "Заказы" };

/** Все заказы со статусами и тревогами (ТЗ 11). Персональные данные клиентов здесь не показываются. */
export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await guardPage("orders.view");
  await sweepExpired();
  const raw = (await searchParams).status;
  const status = raw && raw in STATUS_TEXT ? (raw as OrderStatus) : undefined;
  const [orders, counts] = await Promise.all([
    prisma.order.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, number: true, status: true, deliveryAt: true, confirmBy: true, orderTotal: true, bath: { select: { title: true } } },
    }),
    prisma.order.groupBy({ by: ["status"], _count: true }),
  ]);
  // eslint-disable-next-line react-hooks/purity -- серверный компонент: отрисовывается один раз на запрос, «сейчас» — время запроса
  const now = Date.now();
  return (
    <>
      <h1 className="font-display mb-4 text-3xl text-navy">Заказы</h1>
      <nav className="mb-6 flex flex-wrap gap-2 text-sm">
        <a href="/admin/orders" className={`rounded-full border px-3 py-1 ${!status ? "border-navy bg-navy text-paper" : "border-navy/20"}`}>
          Все
        </a>
        {(Object.keys(STATUS_TEXT) as OrderStatus[]).map((s) => (
          <a key={s} href={`/admin/orders?status=${s}`} className={`rounded-full border px-3 py-1 ${status === s ? "border-navy bg-navy text-paper" : "border-navy/20"}`}>
            {STATUS_TEXT[s]} · {counts.find((c) => c.status === s)?._count ?? 0}
          </a>
        ))}
      </nav>
      <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" data-testid="admin-orders">
        <thead className="text-ink/70">
          <tr>
            <th className="py-2 pr-4 font-medium">№</th>
            <th className="py-2 pr-4 font-medium">Баня</th>
            <th className="py-2 pr-4 font-medium">Доставка</th>
            <th className="py-2 pr-4 font-medium">Статус</th>
            <th className="py-2 font-medium">Сумма</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => {
            const alarm = o.status === "awaiting_confirmation" && o.confirmBy.getTime() - now < 3 * 60_000;
            return (
              <tr key={o.id} className={`border-t border-navy/10 ${alarm ? "bg-red-50" : ""}`}>
                <td className="py-2 pr-4">{o.number}</td>
                <td className="py-2 pr-4">{o.bath.title}</td>
                <td className="py-2 pr-4">{dt(o.deliveryAt)}</td>
                <td className="py-2 pr-4">
                  {STATUS_TEXT[o.status]}
                  {alarm && " · нет подтверждения"}
                </td>
                <td className="py-2">{rub(o.orderTotal)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
        </div>
    </>
  );
}

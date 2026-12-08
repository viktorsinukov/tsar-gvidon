import type { OrderView } from "@/server/orders";
import { dt, rub } from "@/lib/format";

const STATUS_CLS: Record<string, string> = {
  awaiting_payment: "bg-amber-100 text-amber-900",
  awaiting_confirmation: "bg-amber-100 text-amber-900",
  confirmed: "bg-emerald-100 text-emerald-900",
  cancelled: "bg-gray-200 text-gray-700",
  breached: "bg-red-100 text-red-900",
};

export function OrderStatus({ v }: { v: Pick<OrderView, "status" | "statusText"> }) {
  return (
    <span data-testid="order-status" className={`inline-flex rounded-full px-3 py-1 text-sm font-medium ${STATUS_CLS[v.status] ?? "bg-navy/10 text-navy"}`}>
      {v.statusText}
    </span>
  );
}

/** Общая часть экрана заказа для клиента и владельца: время, адрес, состав, шкала отмены, контакт. */
export function OrderDetails({ v }: { v: OrderView }) {
  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl bg-white p-5 text-sm">
        <p>
          <span className="text-ink/70">Доставка:</span> {dt(v.deliveryAt)}
        </p>
        <p>
          <span className="text-ink/70">Забор:</span> {dt(v.pickupAt)}
        </p>
        <p>
          <span className="text-ink/70">{v.selfPickup ? "Самовывоз:" : "Адрес:"}</span> {v.addressText}
        </p>
        {v.comment && (
          <p>
            <span className="text-ink/70">Пожелания:</span> {v.comment}
          </p>
        )}
        <p className="mt-2" data-testid="counterpart">
          <span className="text-ink/70">{v.as === "client" ? "Владелец" : "Клиент"}:</span> {v.counterpart.name}, {v.counterpart.phone}
          {!v.counterpart.revealed && <span className="text-ink/70"> — телефон откроется за 3 ч до доставки</span>}
        </p>
      </section>

      <section className="rounded-2xl bg-white p-5">
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm" data-testid="order-lines">
          {v.lines.map((l, i) => (
            <div key={i} className="contents">
              <dt>
                {l.title}
                {l.qty > 1 ? ` × ${l.qty}` : ""}
              </dt>
              <dd>{rub(l.total)}</dd>
            </div>
          ))}
          <dt className="border-t border-navy/10 pt-2 font-semibold">Итого</dt>
          <dd className="border-t border-navy/10 pt-2 font-semibold">{rub(v.totals.order)}</dd>
          <dt className="text-ink/70">Залог</dt>
          <dd className="text-ink/70">{rub(v.totals.deposit)}</dd>
        </dl>
      </section>

      {["awaiting_confirmation", "confirmed"].includes(v.status) && (
        <section className="rounded-2xl bg-paper p-5 text-sm">
          <h2 className="mb-1 font-semibold text-navy">Условия отмены</h2>
          {v.status === "awaiting_confirmation" && <p>Пока владелец не подтвердил — отмена бесплатна.</p>}
          <p>до {dt(v.schedule.freeUntil)} — бесплатно; до {dt(v.schedule.midUntil)} — удержание {rub(v.schedule.midRetained)}; позже — {rub(v.schedule.lateRetained)}.</p>
        </section>
      )}
      {v.cancelReason && <p className="rounded-lg bg-gray-100 px-3 py-2 text-sm">Причина: {v.cancelReason}</p>}
    </div>
  );
}

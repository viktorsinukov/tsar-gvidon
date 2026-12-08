import type { Metadata } from "next";
import { prisma, type OrderStatus } from "@gvidon/db";
import { ownerCommission, type OwnerTariff } from "@gvidon/shared";
import { requireOwner } from "@/server/owner";
import { sweepExpired } from "@/server/orders";
import { ownDrivers, packingList, packingOf } from "@/server/logistics";
import { NewBookingCard } from "@/components/owner/SummaryClient";
import { dayMon, hm, rub, shortRange } from "@/lib/format";
import { OrdersTable, type OrderRow } from "./OrdersTable";

export const metadata: Metadata = { title: "Заявки" };

const PILL: Record<OrderStatus, [string, string]> = {
  awaiting_payment: ["ждёт оплаты", "wait"],
  awaiting_confirmation: ["ждёт вас", "wait"],
  confirmed: ["подтверждена", "ok"],
  in_transit: ["в пути", "navy"],
  at_client: ["в аренде", "navy"],
  pickup: ["забор", "navy"],
  returned: ["сдан — примите", "wait"],
  completed: ["завершена · акт ✓", "ok"],
  cancelled: ["отменена", "bad"],
  breached: ["срыв", "bad"],
};

const FILTERS: { id: string; label: string; has: (s: OrderStatus) => boolean }[] = [
  { id: "all", label: "Все", has: () => true },
  { id: "new", label: "Новые", has: (s) => s === "awaiting_confirmation" },
  { id: "confirmed", label: "Подтверждены", has: (s) => s === "confirmed" },
  { id: "rent", label: "В аренде", has: (s) => s === "in_transit" || s === "at_client" || s === "pickup" || s === "returned" },
  { id: "done", label: "Завершены", has: (s) => s === "completed" },
  { id: "cancelled", label: "Отменены", has: (s) => s === "cancelled" || s === "breached" },
];

const ACTIVE: OrderStatus[] = ["awaiting_confirmation", "confirmed", "in_transit", "at_client", "pickup", "returned"];

/** Прототип «5.3 Заявки»: новая бронь на ответ, таблица заказов, лист сборки и «кто везёт» по каждому заказу. */
export default async function OwnerOrders({ searchParams }: { searchParams: Promise<{ f?: string; open?: string }> }) {
  const owner = await requireOwner();
  if (!owner) return null;
  await sweepExpired();
  const sp = await searchParams;
  const ownerId = owner.session.userId;
  const [partner, orders, drivers] = await Promise.all([
    prisma.partnerProfile.findUnique({ where: { userId: ownerId }, select: { tariff: true } }),
    prisma.order.findMany({
      where: { bath: { ownerId }, status: { not: "awaiting_payment" } },
      orderBy: [{ deliveryAt: "desc" }],
      take: 200,
      select: {
        id: true,
        number: true,
        status: true,
        deliveryAt: true,
        pickupAt: true,
        confirmBy: true,
        addressText: true,
        selfPickup: true,
        comment: true,
        rentTotal: true,
        extrasTotal: true,
        deliveryTotal: true,
        deposit: true,
        groupId: true,
        cancelReason: true,
        bath: { select: { title: true } },
        lines: { select: { kind: true, title: true, quantity: true, total: true } },
        trips: { select: { leg: true, status: true, driverId: true } },
      },
    }),
    ownDrivers(ownerId),
  ]);
  const tariff: OwnerTariff = partner?.tariff ?? "start";
  const net = (o: (typeof orders)[number]) => o.rentTotal + o.extrasTotal + o.deliveryTotal - ownerCommission(o.rentTotal + o.extrasTotal, tariff);
  const filter = FILTERS.find((f) => f.id === sp.f) ?? FILTERS[0]!;
  const shown = orders.filter((o) => filter.has(o.status));
  const fresh = orders.filter((o) => o.status === "awaiting_confirmation").sort((a, b) => a.confirmBy.getTime() - b.confirmBy.getTime());
  const packIds = shown.slice(0, 40).map((o) => o.id);
  const [packing, lists, driverUsers] = await Promise.all([
    packingOf(packIds),
    Promise.all(packIds.map(async (id) => [id, await packingList(id, ownerId)] as const)),
    prisma.user.findMany({ where: { id: { in: [...new Set(orders.flatMap((o) => o.trips.map((t) => t.driverId)).filter((x): x is string => !!x))] } }, select: { id: true, name: true } }),
  ]);
  const listMap = new Map(lists);
  const mates = (o: (typeof orders)[number]) => (o.groupId ? orders.filter((x) => x.groupId === o.groupId && x.id !== o.id && x.status !== "cancelled") : []);

  const rows: OrderRow[] = shown.map((o) => {
    const p = packing.get(o.id);
    const km = (k: string) => o.lines.find((l) => l.kind === k)?.title.match(/(\d+(?:[.,]\d+)?) км/)?.[1];
    const extras = o.lines.filter((l) => l.kind === "extra" || l.kind === "branded_extra");
    const others = mates(o);
    const leg = (kind: "delivery" | "pickup") => {
      const line = o.lines.find((l) => l.kind === kind);
      const trip = o.trips.find((t) => t.leg === kind && t.status !== "cancelled");
      const at = kind === "delivery" ? o.deliveryAt : o.pickupAt;
      const done = kind === "delivery" ? !["awaiting_confirmation", "confirmed"].includes(o.status) : ["returned", "completed"].includes(o.status);
      return {
        kind,
        when: `${dayMon(at)}, ${hm(at)}${done ? " · выполнено ✓" : ""}`,
        route: kind === "delivery" ? `база → ${o.addressText.split(",")[0]}${km("delivery") ? `, ${km("delivery")} км` : ""}` : `${o.addressText.split(",")[0]} → база`,
        amount: line?.total ?? 0,
        who: trip ? "portal" : ((kind === "delivery" ? p?.deliveryBy : p?.pickupBy) ?? "self"),
        portal: trip ? (trip.driverId ? `Назначен: ${driverUsers.find((u) => u.id === trip.driverId)?.name ?? "водитель"}` : "Ищем водителя…") : null,
        locked: done || !ACTIVE.slice(1).includes(o.status),
      };
    };
    const groups = listMap.get(o.id) ?? [];
    const allDone = o.status === "completed";
    return {
      id: o.id,
      number: o.number,
      bath: others.length ? `${o.bath.title} + ${others.map((m) => m.bath.title.toLowerCase().includes("чан") ? "чан" : m.bath.title).join(", ")}` : o.bath.title,
      dates: shortRange(o.deliveryAt, o.pickupAt),
      addr: o.selfPickup ? "самовывоз" : `${o.addressText.split(",")[0]}${km("delivery") ? `, ${km("delivery")} км` : ""}`,
      extras: [extras.length ? extras.map((l) => `${l.title.replace(/^★ /, "").toLowerCase()}${l.quantity > 1 ? ` ×${l.quantity}` : ""}`).join(", ") : "", o.lines.some((l) => l.kind === "bather") ? "банщик" : ""].filter(Boolean).join(" + ") || "—",
      status: o.status === "cancelled" && o.cancelReason ? `отменена · ${o.cancelReason.slice(0, 30)}` : PILL[o.status][0],
      pill: PILL[o.status][1],
      sum: rub(net(o)),
      when: o.status === "awaiting_confirmation" || o.status === "confirmed" ? `выезд ${dayMon(o.deliveryAt)} в ${hm(new Date(o.deliveryAt.getTime() - 45 * 60_000))}` : PILL[o.status][0],
      legs: o.selfPickup || !ACTIVE.includes(o.status) ? [] : [leg("delivery"), leg("pickup")],
      legsPaid: (o.lines.find((l) => l.kind === "delivery")?.total ?? 0) + (o.lines.find((l) => l.kind === "pickup")?.total ?? 0),
      groups,
      checked: allDone ? groups.flatMap((g) => g.items.map((i) => i.key)) : (p?.checked ?? []),
      ready: allDone || (p?.ready ?? false),
      readonly: !ACTIVE.includes(o.status),
    };
  });

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Заявки</h1>
        <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Подтверждать — не дольше 10 минут</span>
      </div>
      {fresh.length > 0 && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "10px" }} data-testid="new-orders">
          {fresh.map((o) => {
            const others = mates(o);
            const extra = o.lines.filter((l) => l.kind === "extra" || l.kind === "branded_extra").map((l) => l.title.replace(/^★ /, "").toLowerCase());
            return (
              <li key={o.id}>
                <NewBookingCard
                  id={o.id}
                  number={o.number}
                  title={`${o.bath.title}${others.length ? " + чан" : ""} · ${dayMon(o.deliveryAt)} ${hm(o.deliveryAt)} → ${dayMon(o.pickupAt)} ${hm(o.pickupAt)}`}
                  until={o.confirmBy.toISOString()}
                  details={[o.selfPickup ? "самовывоз" : o.addressText, ...extra, o.lines.some((l) => l.kind === "bather") ? "заявка на банщика" : "", o.comment ? `комментарий: «${o.comment.slice(0, 80)}»` : ""].filter(Boolean).join(" · ")}
                  footer={`Вам после комиссии: ${rub(net(o))} · залог клиента ${rub(o.deposit)} заморожен`}
                />
              </li>
            );
          })}
        </ul>
      )}
      <nav style={{ display: "flex", flexWrap: "wrap", gap: "8px" }} aria-label="Фильтр заявок">
        {FILTERS.map((f) => {
          const n = orders.filter((o) => f.has(o.status)).length;
          const on = f.id === filter.id;
          return (
            <a key={f.id} href={f.id === "all" ? "/owner/orders" : `/owner/orders?f=${f.id}`} className={on ? "pill navy" : "pill"} style={{ textDecoration: "none", color: on ? "#f3e9d8" : "#15263b" }}>
              {f.label}
              {f.id !== "all" && n ? ` · ${n}` : ""}
            </a>
          );
        })}
      </nav>
      {rows.length === 0 ? (
        <p className="muted" data-testid="all-orders">
          Заказов пока нет.
        </p>
      ) : (
        <OrdersTable rows={rows} drivers={drivers.map((d) => ({ id: d.id, name: d.name, onDuty: d.onDuty }))} initialOpen={sp.open ?? rows.find((r) => !r.readonly && r.pill !== "wait")?.id ?? null} />
      )}
      <div className="card" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: "14px" }}>
        <span className="tag">ПРАВИЛО</span>
        <span style={{ fontSize: "14px" }}>Телефоны откроются вам и клиенту за 3 часа до доставки. До этого — только чат через платформу.</span>
      </div>
    </>
  );
}

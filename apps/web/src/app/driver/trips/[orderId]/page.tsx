import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@gvidon/db";
import { canRevealPhone, maskPhone, navigatorUrl, sanitizeKit } from "@gvidon/shared";
import { actRights, actsFor, autoAcceptPickups } from "@/server/acts";
import { orderPoint, requireDriver } from "@/server/drivers";
import { orderFor, STATUS_TEXT } from "@/server/orders";
import { basePoint } from "@/server/owner";
import { dt } from "@/lib/format";
import { ActsPanel } from "@/components/orders/ActsPanel";
import { DriverWithdraw } from "@/components/orders/BreachActions";
import { DRIVER_FREE_WITHDRAW_HOURS } from "@gvidon/shared";

export const metadata: Metadata = { title: "Рейс" };

/** Рейс водителя: адреса, «В навигатор», телефон клиента за 3 ч, акты выдачи и забора по своему плечу. */
export default async function DriverTrip({ params }: { params: Promise<{ orderId: string }> }) {
  // eslint-disable-next-line react-hooks/purity -- серверный компонент: отрисовывается один раз на запрос, «сейчас» — время запроса
  const now = Date.now();
  const d = await requireDriver();
  if (!d) notFound();
  await autoAcceptPickups();
  const loaded = await orderFor((await params).orderId, d.session.userId);
  if (!loaded || loaded.as !== "driver") notFound();
  const { order } = loaded;
  const [acts, bath, base, addr] = await Promise.all([
    actsFor(order.id, d.session.userId),
    prisma.bath.findUnique({ where: { id: order.bathId }, select: { kit: true, baseAddress: true } }),
    basePoint(order.bathId),
    orderPoint(order.id),
  ]);
  const kit = sanitizeKit(bath?.kit).map((k) => ({ item: k.item, label: k.label }));
  const active = ["confirmed", "in_transit", "at_client", "pickup"].includes(order.status);
  const reveal = active && canRevealPhone(new Date(), order.deliveryAt);
  const legs = loaded.driverLegs;
  const baseText = bath?.baseAddress ?? "стоянка владельца";
  return (
    <>
      <Link href="/driver/trips" style={{ fontSize: "14px" }}>
        ← Мои рейсы
      </Link>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">
          {legs.includes("pickup") && !legs.includes("delivery") ? "Забор" : "Рейс"} {order.number} · {order.bath.title}
        </h1>
        <span className="pill navy" data-testid="order-status">
          {STATUS_TEXT[order.status]}
        </span>
      </div>
      <section className="card" style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "16px" }}>
        {legs.includes("delivery") && (
          <p>
            <b>Доставка</b> {dt(order.deliveryAt)}: {baseText} → {order.addressText}
          </p>
        )}
        {legs.includes("pickup") && (
          <p>
            <b>Забор</b> {dt(order.pickupAt)}: {order.addressText} → {baseText}
          </p>
        )}
        <p data-testid="client-phone">
          Клиент: {order.client.name ?? "Клиент"}, {reveal ? order.client.phone : maskPhone(order.client.phone)}
          {!reveal && active && " — номер откроется за 3 часа до доставки"}
        </p>
        {base && addr && (
          <a
            className="pbtn dark"
            style={{ width: "fit-content" }}
            href={legs.includes("delivery") && ["confirmed", "in_transit"].includes(order.status) ? navigatorUrl(base, addr) : navigatorUrl(addr, base)}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="navigator"
          >
            В навигатор
          </a>
        )}
      </section>
      {order.trips
        .filter((t) => t.driverId === d.session.userId && t.status === "assigned" && !acts.some((a) => a.stage === (t.leg === "delivery" ? "handover" : "pickup")) && (t.leg === "pickup" || order.status === "confirmed"))
        .map((t) => {
          const at = t.leg === "delivery" ? order.deliveryAt : order.pickupAt;
          return (
            <div key={t.id} id="withdraw" className="card" style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <p className="muted" style={{ margin: 0 }}>{t.leg === "delivery" ? "Доставка" : "Забор"}: не успеваете — откажитесь заранее, рейс вернётся в ленту.</p>
              <DriverWithdraw tripId={t.id} paid={at.getTime() - now < DRIVER_FREE_WITHDRAW_HOURS * 3_600_000} />
            </div>
          );
        })}
      {active || order.status === "completed" ? (
        <section id="acts" className="card">
          <h2>Акты: выдача и приёмка бани</h2>
          <p className="muted" style={{ marginTop: 0, fontSize: "14px" }}>
            Замечания с фото уйдут владельцу. Решение по залогу принимает владелец — водитель залог не удерживает и денег с клиента не берёт. Клиента нет на месте — фото и геометка, на возражения у клиента 24 часа.
          </p>
          <ActsPanel orderId={order.id} as="driver" status={order.status} rights={actRights(order, d.session.userId)} kit={kit} acts={acts} />
        </section>
      ) : null}
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@gvidon/db";
import { canRevealPhone, KIT_ITEMS, maskPhone, navigatorUrl, sanitizeKit } from "@gvidon/shared";
import { actRights, actsFor, autoAcceptPickups } from "@/server/acts";
import { orderPoint, requireDriver } from "@/server/drivers";
import { orderFor, STATUS_TEXT } from "@/server/orders";
import { basePoint } from "@/server/owner";
import { dt } from "@/lib/format";
import { ActsPanel } from "@/components/orders/ActsPanel";

export const metadata: Metadata = { title: "Рейс" };

/** Рейс водителя: адреса, «В навигатор», телефон клиента за 3 ч, акты выдачи и забора по своему плечу. */
export default async function DriverTrip({ params }: { params: Promise<{ orderId: string }> }) {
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
  const kit = sanitizeKit(bath?.kit).map((k) => ({ item: k.item, label: KIT_ITEMS[k.item] }));
  const active = ["confirmed", "in_transit", "at_client", "pickup"].includes(order.status);
  const reveal = active && canRevealPhone(new Date(), order.deliveryAt);
  const legs = loaded.driverLegs;
  const baseText = bath?.baseAddress ?? "стоянка владельца";
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <Link href="/driver/trips" className="text-sm text-navy underline">
        ← Мои рейсы
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl text-navy">
          №{order.number} · {order.bath.title}
        </h1>
        <span className="rounded-full bg-paper px-3 py-1 text-sm" data-testid="order-status">
          {STATUS_TEXT[order.status]}
        </span>
      </div>
      <section className="flex flex-col gap-2 rounded-2xl bg-paper p-4 text-sm">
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
            className="btn inline-flex w-fit items-center rounded-full bg-navy px-5 text-paper"
            href={legs.includes("delivery") && ["confirmed", "in_transit"].includes(order.status) ? navigatorUrl(base, addr) : navigatorUrl(addr, base)}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="navigator"
          >
            В навигатор
          </a>
        )}
      </section>
      {active || order.status === "completed" ? <ActsPanel orderId={order.id} as="driver" status={order.status} rights={actRights(order, d.session.userId)} kit={kit} acts={acts} /> : null}
    </div>
  );
}

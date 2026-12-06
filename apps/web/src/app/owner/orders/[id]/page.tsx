import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@gvidon/db";
import { breachPenalty, KIT_ITEMS, sanitizeKit } from "@gvidon/shared";
import { OwnerWithdraw } from "@/components/orders/BreachActions";
import { actRights, actsFor, autoAcceptPickups } from "@/server/acts";
import { orderFor, orderView } from "@/server/orders";
import { ActsPanel } from "@/components/orders/ActsPanel";
import { requireOwner } from "@/server/owner";
import { Chat } from "@/components/orders/Chat";
import { Countdown } from "@/components/orders/Countdown";
import { OrderDetails, OrderStatus } from "@/components/orders/OrderDetails";
import { OwnerDecision } from "./OwnerDecision";
import { LogisticsPanel } from "@/components/drivers/LogisticsPanel";
import { logisticsFor } from "@/server/drivers";

const ACTIVE = ["confirmed", "in_transit", "at_client", "pickup", "returned", "completed"];

export const metadata: Metadata = { title: "Заявка" };

export default async function OwnerOrder({ params }: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner();
  if (!owner) notFound();
  await autoAcceptPickups();
  const loaded = await orderFor((await params).id, owner.session.userId);
  if (!loaded || loaded.as !== "owner") notFound();
  const v = orderView(loaded);
  const [acts, bath] = await Promise.all([actsFor(v.id, owner.session.userId), prisma.bath.findUnique({ where: { id: v.bath.id }, select: { kit: true } })]);
  const kit = sanitizeKit(bath?.kit).map((k) => ({ item: k.item, label: KIT_ITEMS[k.item] }));
  const trips = await logisticsFor(v.id);
  const legLines = loaded.order.lines.filter((l): l is typeof l & { kind: "delivery" | "pickup" } => l.kind === "delivery" || l.kind === "pickup");
  const showLogistics = !v.selfPickup && ["confirmed", "in_transit", "at_client", "pickup"].includes(v.status) && legLines.length > 0;
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <Link href="/owner/orders" className="text-sm text-navy underline">
        ← Заявки
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl text-navy">
          №{v.number} · {v.bath.title}
        </h1>
        <OrderStatus v={v} />
        {v.status === "awaiting_confirmation" && <Countdown until={v.confirmBy} label="на ответ" />}
      </div>
      {v.canConfirm && <OwnerDecision orderId={v.id} />}
      {v.status === "breached" && v.cancelReason && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900">Заказ сорван: {v.cancelReason}</p>}
      {showLogistics && <LogisticsPanel orderId={v.id} legs={legLines.map((l) => ({ leg: l.kind, amount: l.total, trip: trips.find((t) => t.leg === l.kind) ?? null }))} />}
      {ACTIVE.includes(v.status) && <ActsPanel orderId={v.id} as="owner" status={v.status} rights={actRights(loaded.order, owner.session.userId)} kit={kit} acts={acts} />}
      <OrderDetails v={v} />
      {v.status === "confirmed" && new Date(v.deliveryAt) > new Date() && <OwnerWithdraw orderId={v.id} penalty={breachPenalty(v.id, v.totals.order).amount} />}
      {!["cancelled", "breached"].includes(v.status) && <Chat orderId={v.id} />}
    </div>
  );
}

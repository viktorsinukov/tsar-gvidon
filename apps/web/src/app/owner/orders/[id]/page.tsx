import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { orderFor, orderView } from "@/server/orders";
import { requireOwner } from "@/server/owner";
import { Chat } from "@/components/orders/Chat";
import { Countdown } from "@/components/orders/Countdown";
import { OrderDetails, OrderStatus } from "@/components/orders/OrderDetails";
import { OwnerDecision } from "./OwnerDecision";

export const metadata: Metadata = { title: "Заявка" };

export default async function OwnerOrder({ params }: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner();
  if (!owner) notFound();
  const loaded = await orderFor((await params).id, owner.session.userId);
  if (!loaded || loaded.as !== "owner") notFound();
  const v = orderView(loaded);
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
      <OrderDetails v={v} />
      {!["cancelled", "breached"].includes(v.status) && <Chat orderId={v.id} />}
    </div>
  );
}

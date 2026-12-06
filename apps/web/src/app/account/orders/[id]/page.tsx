import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { orderFor, orderView } from "@/server/orders";
import { currentSession } from "@/server/session";
import { Chat } from "@/components/orders/Chat";
import { Countdown } from "@/components/orders/Countdown";
import { OrderDetails, OrderStatus } from "@/components/orders/OrderDetails";
import { ClientActions } from "./ClientActions";

export const metadata: Metadata = { title: "Заказ" };
export const dynamic = "force-dynamic";

export default async function ClientOrder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await currentSession();
  if (!s) redirect(`/login?next=/account/orders/${encodeURIComponent(id)}`);
  const loaded = await orderFor(id, s.userId);
  if (!loaded || loaded.as !== "client") notFound();
  const v = orderView(loaded);
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 px-6 py-10">
      <Link href="/account/orders" className="text-sm text-navy underline">
        ← Мои заказы
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl text-navy">
          Заказ №{v.number} · {v.bath.title}
        </h1>
        <OrderStatus v={v} />
      </div>
      {v.status === "awaiting_confirmation" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Владелец подтвердит заявку — <Countdown until={v.confirmBy} label="осталось" />
        </p>
      )}
      {v.status === "breached" && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900">
          Владелец не ответил вовремя, даты освобождены. <Link href="/" className="underline">Подобрать другую баню</Link>
        </p>
      )}
      <OrderDetails v={v} />
      {v.canCancel && <ClientActions orderId={v.id} confirmed={v.status === "confirmed"} />}
      {!["cancelled", "breached"].includes(v.status) && <Chat orderId={v.id} />}
    </main>
  );
}

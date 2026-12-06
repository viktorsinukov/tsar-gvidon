import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { canReportNoDelivery, KIT_ITEMS, sanitizeKit } from "@gvidon/shared";
import { NoDelivery, Replacements } from "@/components/orders/BreachActions";
import { replacementsFor } from "@/server/breach";
import { actRights, actsFor, autoAcceptPickups } from "@/server/acts";
import { orderFor, orderView } from "@/server/orders";
import { ActsPanel } from "@/components/orders/ActsPanel";
import { currentSession } from "@/server/session";
import { Chat } from "@/components/orders/Chat";
import { Countdown } from "@/components/orders/Countdown";
import { OrderDetails, OrderStatus } from "@/components/orders/OrderDetails";
import { ReviewForm } from "@/components/orders/ReviewForm";
import { ClientActions } from "./ClientActions";

const ACTIVE = ["confirmed", "in_transit", "at_client", "pickup", "returned", "completed"];

export const metadata: Metadata = { title: "Заказ" };
export const dynamic = "force-dynamic";

export default async function ClientOrder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await currentSession();
  if (!s) redirect(`/login?next=/account/orders/${encodeURIComponent(id)}`);
  await autoAcceptPickups();
  const loaded = await orderFor(id, s.userId);
  if (!loaded || loaded.as !== "client") notFound();
  const v = orderView(loaded);
  const [acts, bath, review] = await Promise.all([
    actsFor(v.id, s.userId),
    prisma.bath.findUnique({ where: { id: v.bath.id }, select: { kit: true } }),
    prisma.review.findUnique({ where: { orderId: v.id }, select: { rating: true, text: true, reply: true } }),
  ]);
  const kit = sanitizeKit(bath?.kit).map((k) => ({ item: k.item, label: KIT_ITEMS[k.item] }));
  const replacements = v.status === "breached" ? await replacementsFor(v.id, s.userId) : null;
  const handoverSigned = acts.some((a) => a.stage === "handover" && a.status === "signed");
  const noDelivery = !v.selfPickup && !handoverSigned && canReportNoDelivery(v.status, new Date(v.deliveryAt), new Date());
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
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900" data-testid="breach-note">
          {v.cancelReason ? `Заказ сорван: ${v.cancelReason}.` : "Владелец не ответил вовремя, даты освобождены."} Оплата по сорванному заказу не списывается.
        </p>
      )}
      {replacements?.replacedBy && (
        <p className="text-sm">
          Вы забронировали замену:{" "}
          <Link href={`/account/orders/${replacements.replacedBy}`} className="underline" data-testid="replacement-link">
            открыть новый заказ
          </Link>
        </p>
      )}
      {replacements && !replacements.replacedBy && (
        <Replacements
          orderId={v.id}
          items={replacements.items.map((b) => ({ id: b.id, title: b.title, capacity: b.capacity, total: b.quote.orderTotal, photoId: b.photoId }))}
          deliveryAt={replacements.deliveryAt.toISOString()}
          pickupAt={replacements.pickupAt.toISOString()}
          shifted={replacements.shifted}
        />
      )}
      {noDelivery && <NoDelivery orderId={v.id} />}
      <OrderDetails v={v} />
      {ACTIVE.includes(v.status) && <ActsPanel orderId={v.id} as="client" status={v.status} rights={actRights(loaded.order, s.userId)} kit={kit} acts={acts} />}
      {v.status === "completed" && !review && <ReviewForm orderId={v.id} />}
      {review && (
        <section className="rounded-2xl bg-paper p-4 text-sm" data-testid="my-review">
          <p className="text-gold">{"★".repeat(review.rating)}</p>
          {review.text && <p>{review.text}</p>}
          {review.reply && <p className="mt-2 text-ink/70">Ответ владельца: {review.reply}</p>}
        </section>
      )}
      {v.canCancel && <ClientActions orderId={v.id} confirmed={v.status === "confirmed"} />}
      {!["cancelled", "breached"].includes(v.status) && <Chat orderId={v.id} />}
    </main>
  );
}

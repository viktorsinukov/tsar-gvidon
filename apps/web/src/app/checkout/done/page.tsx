import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { DEFAULT_SETTINGS } from "@gvidon/shared";
import { Countdown } from "@/components/orders/Countdown";
import { rub } from "@/lib/format";
import { currentSession } from "@/server/session";

export const metadata: Metadata = { title: "Бронь отправлена" };
export const dynamic = "force-dynamic";

const MON = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const short = (d: Date) => {
  const m = new Date(d.getTime() + 3 * 3_600_000);
  return `${m.getUTCDate()} ${MON[m.getUTCMonth()]}, ${String(m.getUTCHours()).padStart(2, "0")}:${String(m.getUTCMinutes()).padStart(2, "0")}`;
};

/** Шаг 4 «Бронь отправлена» по прототипу «4к. Оформление брони». */
export default async function DonePage({ searchParams }: { searchParams: Promise<{ g?: string }> }) {
  const s = await currentSession();
  if (!s) redirect("/login?next=/account/orders");
  const g = (await searchParams).g ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(g)) notFound();
  const orders = await prisma.order.findMany({
    where: { groupId: g, clientId: s.userId },
    orderBy: { number: "asc" },
    select: { id: true, number: true, status: true, deliveryAt: true, confirmBy: true, orderTotal: true, deposit: true, paymentId: true, bath: { select: { title: true } }, lines: { where: { kind: "bather" }, select: { meta: true } } },
  });
  if (orders.length === 0) notFound();
  const first = orders[0]!;
  const payment = first.paymentId ? await prisma.payment.findUnique({ where: { id: first.paymentId }, select: { amount: true, bonusUsed: true, deposit: true } }) : null;
  const total = orders.reduce((a, o) => a + o.orderTotal, 0);
  const deposit = orders.reduce((a, o) => a + o.deposit, 0);
  const freeUntil = new Date(first.deliveryAt.getTime() - DEFAULT_SETTINGS.cancellation.freeBeforeHours * 3_600_000);
  const bather = first.lines[0]?.meta as { hours?: number; adults?: number } | undefined;
  const flow = [
    ["✓", "Оплачено", "залог заморожен", "#3e6a4a", "#ffffff"],
    ["●", "Владелец подтверждает", `до ${DEFAULT_SETTINGS.timers.ownerConfirmMinutes} минут`, "#c9962f", "#fbf3e0"],
    ["○", "Баня в пути", `${short(first.deliveryAt)}, статус в кабинете`, "#a09a92", "#ffffff"],
    ["○", "Приёмка с фото", "акт приёмки откроется в кабинете", "#a09a92", "#ffffff"],
    ["○", "Сдача и залог", "разморозим после сдачи", "#a09a92", "#ffffff"],
  ] as const;

  return (
    <main className="p-BookingDesktop" style={{ fontFamily: "var(--font-manrope), sans-serif", color: "#15263b", background: "#ffffff" }}>
      <header style={{ minHeight: "72px", padding: "0 48px", background: "#15263b", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
        <a href="/" style={{ fontFamily: "var(--font-monomakh), serif", fontSize: "28px", color: "#f3e9d8", textDecoration: "none" }}>
          Царь Гвидон
        </a>
        <span style={{ fontSize: "14px", color: "#e8dcc6" }}>Защищённая оплата · поддержка 9:00–23:00</span>
      </header>
      <div style={{ maxWidth: "860px", margin: "0 auto", padding: "40px 24px 64px", display: "flex", flexDirection: "column", gap: "20px" }}>
        <section className="card" style={{ background: "#fbf3e0", border: "2px solid #c9962f" }} data-testid="booking-sent">
          <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "34px", fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{first.status === "awaiting_confirmation" ? <Countdown until={first.confirmBy.toISOString()} label="" /> : "✓"}</span>
            <span className="tag">{first.status === "awaiting_confirmation" ? "НА ПОДТВЕРЖДЕНИЕ" : "ПОДТВЕРЖДЕНО"}</span>
          </div>
          <h1 style={{ margin: 0, fontSize: "28px", fontWeight: 800 }}>Бронь отправлена владельцу</h1>
          <p style={{ margin: 0, fontSize: "15px", lineHeight: "24px", color: "#5a4a3c" }}>
            Оплачено {rub(payment?.amount ?? total)}
            {payment && payment.bonusUsed > 0 ? ` и ${rub(payment.bonusUsed)} бонусами` : ""}, залог {rub(payment?.deposit ?? deposit)} заморожен. Обычно подтверждают за пару минут — пришлём SMS и пуш. Не подтвердит за {DEFAULT_SETTINGS.timers.ownerConfirmMinutes} минут — предложим похожую баню рядом или вернём деньги полностью. Бесплатная отмена — до {short(freeUntil)}.
          </p>
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "4px", fontSize: "14px" }}>
            {orders.map((o) => (
              <li key={o.id}>
                Заказ №{o.number} · {o.bath.title} · {rub(o.orderTotal)}
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2 className="h2">Что дальше</h2>
          {flow.map(([mark, title, note, fg, bg]) => (
            <div key={title} style={{ display: "flex", gap: "12px", alignItems: "center", padding: "10px 12px", borderRadius: "10px", background: bg }}>
              <span style={{ width: "24px", textAlign: "center", fontWeight: 800, color: fg }}>{mark}</span>
              <span style={{ display: "flex", flexDirection: "column" }}>
                <strong>{title}</strong>
                <span style={{ fontSize: "13px", color: "#5a4a3c" }}>{note}</span>
              </span>
            </div>
          ))}
        </section>
        {bather?.hours && (
          <section className="card">
            <span className="tag">БАНЩИК</span>
            <span style={{ fontSize: "14px", lineHeight: "22px" }}>
              Заявка на банщика отправлена: {bather.hours} ч, {bather.adults} взр. Когда мастер пришлёт свой прайс, он появится в личном кабинете — там утвердите и оплатите.
            </span>
          </section>
        )}
        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
          <a href={`/account/orders/${first.id}`} className="pbtn" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
            Открыть личный кабинет
          </a>
          <a href={`/account/orders/${first.id}#chat`} className="ghost" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
            Написать в поддержку
          </a>
        </div>
      </div>
    </main>
  );
}

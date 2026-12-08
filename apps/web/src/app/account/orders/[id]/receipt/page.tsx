import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { orderFor } from "@/server/orders";
import { currentSession } from "@/server/session";
import { dt, rub } from "@/lib/format";

export const metadata: Metadata = { title: "Чек по заказу" };
export const dynamic = "force-dynamic";

const METHOD: Record<string, string> = { card: "банковская карта", sbp: "СБП", certificate: "сертификат «Царь Гвидон»", invoice: "счёт юрлицу" };

/** Чек по заказу. Пока платёжный сервис не подключён — тестовый режим, деньги не списывались. */
export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await currentSession();
  if (!s) redirect(`/login?next=/account/orders/${encodeURIComponent(id)}/receipt`);
  const l = await orderFor(id, s.userId);
  if (!l || l.as !== "client") notFound();
  const o = l.order;
  const pay = o.paymentId ? await prisma.payment.findUnique({ where: { id: o.paymentId } }) : null;
  return (
    <section className="card" style={{ maxWidth: "640px", background: "#ffffff", border: "1px solid #e6e0d6" }} data-testid="receipt">
      <span className="tag">ЧЕК · ТЕСТОВЫЙ РЕЖИМ ОПЛАТЫ</span>
      <h1 className="ch" style={{ fontSize: "24px" }}>
        Заказ {o.number} · {o.bath.title}
      </h1>
      <span className="muted">{dt(o.createdAt)} · ООО «Царь Гвидон» — агент владельца бани</span>
      <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "1fr auto", gap: "6px 16px", fontSize: "14px" }}>
        {o.lines.map((x) => (
          <div key={x.id} style={{ display: "contents" }}>
            <dt style={{ margin: 0 }}>
              {x.title}
              {x.quantity > 1 ? ` × ${x.quantity}` : ""}
            </dt>
            <dd style={{ margin: 0, textAlign: "right" }}>{rub(x.total)}</dd>
          </div>
        ))}
        <dt style={{ margin: 0, fontWeight: 800, borderTop: "1px solid #e6e0d6", paddingTop: "8px" }}>Итого по заказу</dt>
        <dd style={{ margin: 0, fontWeight: 800, borderTop: "1px solid #e6e0d6", paddingTop: "8px", textAlign: "right" }}>{rub(o.orderTotal)}</dd>
        {pay && (
          <>
            <dt style={{ margin: 0 }}>Способ оплаты</dt>
            <dd style={{ margin: 0, textAlign: "right" }}>{METHOD[pay.method] ?? pay.method}</dd>
            {pay.bonusUsed > 0 && (
              <>
                <dt style={{ margin: 0 }}>Оплачено бонусами</dt>
                <dd style={{ margin: 0, textAlign: "right" }}>{rub(pay.bonusUsed)}</dd>
              </>
            )}
            {pay.certUsed > 0 && (
              <>
                <dt style={{ margin: 0 }}>Оплачено сертификатом</dt>
                <dd style={{ margin: 0, textAlign: "right" }}>{rub(pay.certUsed)}</dd>
              </>
            )}
            {pay.refunded > 0 && (
              <>
                <dt style={{ margin: 0 }}>Возвращено</dt>
                <dd style={{ margin: 0, textAlign: "right" }}>{rub(pay.refunded)}</dd>
              </>
            )}
          </>
        )}
        <dt style={{ margin: 0, color: "#3e6a4a" }}>Залог (заморожен, не списан)</dt>
        <dd style={{ margin: 0, color: "#3e6a4a", textAlign: "right" }}>{rub(o.deposit)}</dd>
      </dl>
      <span className="muted" style={{ fontSize: "12px" }}>Платёжный сервис ещё не подключён: деньги не списывались. Фискальный чек придёт на почту после подключения оплаты.</span>
    </section>
  );
}

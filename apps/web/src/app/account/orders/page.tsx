/* eslint-disable @next/next/no-img-element -- превью из /api/media уже уменьшены сервером */
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma, type OrderStatus } from "@gvidon/db";
import { cancellationSchedule } from "@gvidon/shared";
import { sweepExpired } from "@/server/orders";
import { currentSession } from "@/server/session";
import { dayMon, hm, rub, shortRange } from "@/lib/format";

export const metadata: Metadata = { title: "Мои заказы" };
export const dynamic = "force-dynamic";

const ACTIVE: OrderStatus[] = ["awaiting_payment", "awaiting_confirmation", "confirmed", "in_transit", "at_client", "pickup", "returned"];
const DAY = 86_400_000;

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}

/** Прототип «7.0 Мои заказы»: активный заказ с шагами, завершённые с залогом и отзывом, подарок за отзыв. */
export default async function MyOrders({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const s = await currentSession();
  if (!s) redirect("/login?next=/account/orders");
  await sweepExpired();
  const sp = await searchParams;
  const now = new Date();
  const orders = await prisma.order.findMany({
    where: { clientId: s.userId },
    orderBy: { deliveryAt: "desc" },
    take: 100,
    select: {
      id: true,
      number: true,
      status: true,
      groupId: true,
      deliveryAt: true,
      pickupAt: true,
      addressText: true,
      orderTotal: true,
      deposit: true,
      cancelReason: true,
      createdAt: true,
      bath: { select: { id: true, title: true, reviewGift: true, ownerId: true, media: { where: { kind: "bath_photo", status: "ready" }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], take: 1, select: { id: true } } } },
      lines: { select: { kind: true, title: true, quantity: true } },
      events: { where: { toStatus: "confirmed" }, select: { createdAt: true }, take: 1 },
      acts: { select: { stage: true, status: true, decision: true } },
      review: { select: { rating: true } },
    },
  });
  const requests = await prisma.batherRequest.findMany({ where: { clientId: s.userId }, select: { orderId: true, status: true, _count: { select: { offers: { where: { status: "pending" } } } } } });
  const owners = await prisma.user.findMany({ where: { id: { in: [...new Set(orders.map((o) => o.bath.ownerId))] } }, select: { id: true, name: true } });

  // Корзина из нескольких бань — показываем главным первый заказ группы
  const active = orders.filter((o) => ACTIVE.includes(o.status)).sort((a, b) => a.deliveryAt.getTime() - b.deliveryAt.getTime());
  const mains = active.filter((o) => !o.groupId || active.filter((x) => x.groupId === o.groupId).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0]?.id === o.id);
  const done = orders.filter((o) => !ACTIVE.includes(o.status));
  const showDone = sp.f !== "active";
  const showActive = sp.f !== "done";
  const giftable = done.find((o) => o.status === "completed" && !o.review && o.bath.reviewGift);

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Мои заказы</h1>
        <nav style={{ display: "flex", gap: "6px" }} aria-label="Фильтр заказов">
          <a href={sp.f === "active" ? "/account/orders" : "/account/orders?f=active"} className={sp.f === "active" ? "pill navy" : "pill"} style={{ textDecoration: "none", color: sp.f === "active" ? "#f3e9d8" : "#15263b" }}>
            Активные · {mains.length}
          </a>
          <a href={sp.f === "done" ? "/account/orders" : "/account/orders?f=done"} className={sp.f === "done" ? "pill navy" : "pill"} style={{ textDecoration: "none", color: sp.f === "done" ? "#f3e9d8" : "#15263b" }}>
            Завершённые · {done.length}
          </a>
        </nav>
      </div>

      {orders.length === 0 && (
        <p className="muted">
          Заказов пока нет.{" "}
          <a href="/search" style={{ fontWeight: 800 }}>
            Найти баню
          </a>
        </p>
      )}

      {showActive &&
        mains.map((o) => {
          const mates = o.groupId ? active.filter((x) => x.groupId === o.groupId && x.id !== o.id) : [];
          const req = requests.find((r) => r.orderId === o.id);
          const days = Math.max(0, Math.ceil((o.deliveryAt.getTime() - now.getTime()) / DAY));
          const extras = o.lines.filter((l) => l.kind === "extra" || l.kind === "branded_extra").map((l) => l.title.replace(/^★ /, "").toLowerCase());
          const total = o.orderTotal + mates.reduce((a, m) => a + m.orderTotal, 0);
          const deposit = o.deposit + mates.reduce((a, m) => a + m.deposit, 0);
          const sched = cancellationSchedule(o.deliveryAt, total);
          const handover = o.acts.find((a) => a.stage === "handover");
          const confirmed = o.events[0]?.createdAt ?? null;
          const st = o.status;
          const steps = [
            { t: "Оплачено", sub: `${rub(total)} · залог ${rub(deposit)} заморожен`, state: "done" },
            { t: st === "awaiting_confirmation" ? "Ждём владельца" : "Владелец подтвердил", sub: st === "awaiting_confirmation" ? "подтвердит за 10 минут" : confirmed ? `${dayMon(confirmed)}, ${hm(confirmed)}` : "", state: st === "awaiting_confirmation" ? "now" : "done" },
            { t: "Доставка", sub: `${dayMon(o.deliveryAt)} к ${hm(o.deliveryAt)} · телефоны откроются в ${hm(new Date(o.deliveryAt.getTime() - 3 * 3_600_000))}`, state: st === "confirmed" || st === "in_transit" ? "now" : st === "awaiting_confirmation" ? "next" : "done" },
            { t: "Приёмка с фото", sub: handover?.status === "signed" ? "акт подписан" : "акт в приложении", state: st === "at_client" && handover?.status !== "signed" ? "now" : ["at_client", "pickup", "returned"].includes(st) && handover?.status === "signed" ? "done" : "next" },
            { t: "Сдача и залог", sub: `${dayMon(o.pickupAt)}, ${hm(o.pickupAt)} · залог вернём за сутки`, state: st === "pickup" || st === "returned" ? "now" : "next" },
          ];
          return (
            <section key={o.id} style={{ display: "flex", flexDirection: "column", gap: "16px", padding: "20px", borderRadius: "20px", border: "2px solid #c9962f", background: "#ffffff" }} aria-label={`Заказ ${o.number}`} data-testid="active-order">
              <div style={{ display: "flex", flexWrap: "wrap", gap: "18px", alignItems: "center" }}>
                {o.bath.media[0] ? <img src={`/api/media/${o.bath.media[0].id}?w=320`} alt={o.bath.title} style={{ width: "150px", height: "100px", objectFit: "cover", borderRadius: "12px", flex: "none" }} /> : <div className="ph" style={{ width: "150px", height: "100px", flex: "none" }}>ФОТО БАНИ</div>}
                <div style={{ flex: "1 1 320px", display: "flex", flexDirection: "column", gap: "4px" }}>
                  <span className="tag">
                    ЗАКАЗ {o.number} · {days === 0 ? "СЕГОДНЯ" : `ЧЕРЕЗ ${days} ${plural(days, "ДЕНЬ", "ДНЯ", "ДНЕЙ")}`}
                  </span>
                  <strong style={{ fontSize: "20px" }}>
                    {o.bath.title}
                    {mates.map((m) => ` + ${m.bath.title.toLowerCase()}`).join("")}
                  </strong>
                  <span className="muted" style={{ fontSize: "14px" }}>
                    {dayMon(o.deliveryAt)} {hm(o.deliveryAt)} → {dayMon(o.pickupAt)} {hm(o.pickupAt)} · {o.addressText}
                  </span>
                  {(extras.length > 0 || req) && (
                    <span style={{ fontSize: "14px" }}>
                      Допы: {[...extras, req ? (req._count.offers ? `банщик — ${req._count.offers} ${plural(req._count.offers, "предложение ждёт", "предложения ждут", "предложений ждут")} вас` : "банщик — ждём предложений") : ""].filter(Boolean).join(", ")}
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", minWidth: "200px" }}>
                  <a className="pbtn" href={`/account/orders/${o.id}`}>
                    Открыть заказ
                  </a>
                  {req && (
                    <a className="pbtn line" href="/account/bather">
                      Банщик{req._count.offers ? `: ${req._count.offers} ${plural(req._count.offers, "предложение", "предложения", "предложений")}` : ""}
                    </a>
                  )}
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(170px, 100%), 1fr))", gap: "8px" }} data-testid="order-steps">
                {steps.map((x) => (
                  <div key={x.t} style={{ display: "flex", flexDirection: "column", gap: "4px", padding: "12px", borderRadius: "12px", background: x.state === "now" ? "#fbf3e0" : "transparent" }}>
                    <span style={{ color: x.state === "done" ? "#3e6a4a" : x.state === "now" ? "#c9962f" : "#6f6a64", fontWeight: 800 }}>{x.state === "done" ? "✓" : x.state === "now" ? "●" : "○"}</span>
                    <strong style={{ fontSize: "16px" }}>{x.t}</strong>
                    <span className="muted" style={{ fontSize: "14px" }}>
                      {x.sub}
                    </span>
                  </div>
                ))}
              </div>
              {(st === "awaiting_confirmation" || st === "confirmed") && (
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px", padding: "12px 14px", borderRadius: "12px", background: now < sched.freeUntil ? "#e5f4e4" : "#f9eeda", fontSize: "14px" }}>
                  <strong>{now < sched.freeUntil ? `Бесплатная отмена до ${dayMon(sched.freeUntil)}, ${hm(sched.freeUntil)}.` : now < sched.midUntil ? `Сейчас при отмене удержим 15 % — ${rub(sched.midRetained)}.` : `Сейчас при отмене удержим 30 % — ${rub(sched.lateRetained)}.`}</strong>
                  <span className="muted" style={{ flex: 1 }}>
                    {now < sched.freeUntil ? `Потом: до ${hm(sched.midUntil)} — удержим 15 %, позже — 30 %.` : "Залог разморозим в любом случае."}
                  </span>
                  <a href={`/account/orders/${o.id}#cancel`} style={{ fontWeight: 800 }}>
                    Отменить заказ
                  </a>
                </div>
              )}
            </section>
          );
        })}

      {showDone && done.length > 0 && (
        <>
          <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 800 }}>Завершённые</h2>
          <section className="card" style={{ padding: "8px 16px" }}>
            <div style={{ overflowX: "auto" }}>
              <table className="t" style={{ minWidth: "760px" }} data-testid="my-orders">
                <thead>
                  <tr>
                    <th>№</th>
                    <th>Баня</th>
                    <th>Даты</th>
                    <th style={{ textAlign: "right" }}>Сумма</th>
                    <th>Залог</th>
                    <th>Отзыв</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {done.map((o) => {
                    const pick = o.acts.find((a) => a.stage === "pickup");
                    const held = pick?.decision === "cleaning" ? "удержано · уборка" : pick?.decision === "damage" ? "удержано · порча" : null;
                    return (
                      <tr key={o.id}>
                        <td>
                          <a href={`/account/orders/${o.id}`} style={{ fontWeight: 700 }}>
                            {o.number}
                          </a>
                        </td>
                        <td>{o.bath.title}</td>
                        <td>{shortRange(o.deliveryAt, o.pickupAt)}</td>
                        <td className="n">{o.status === "completed" ? rub(o.orderTotal) : "—"}</td>
                        <td>{o.status === "completed" ? <span className={held ? "pill bad" : "pill ok"}>{held ?? "возвращён"}</span> : <span className="pill bad">{o.status === "breached" ? "срыв — деньги вернули" : "отменён"}</span>}</td>
                        <td>{o.review ? <span style={{ color: "#c9962f", letterSpacing: "2px" }}>{"★".repeat(o.review.rating) + "☆".repeat(5 - o.review.rating)}</span> : o.status === "completed" ? <span className="pill wait">ждёт{o.bath.reviewGift === "discount10" ? " · скидка 10 %" : o.bath.reviewGift === "brooms" ? " · веники" : ""}</span> : "—"}</td>
                        <td>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                            {o.status === "completed" && !o.review && (
                              <a className="pbtn" href={`/account/orders/${o.id}#review`} style={{ minHeight: "44px" }}>
                                Оставить отзыв
                              </a>
                            )}
                            {/* Повторный заказ: та же баня и тот же адрес, остаётся выбрать даты */}
                            <a className="pbtn line" href={`/baths/${o.bath.id}?${new URLSearchParams({ addr: o.addressText }).toString()}`} style={{ minHeight: "44px" }} data-testid="repeat-order">
                              Заказать снова
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {giftable && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "14px", padding: "18px 20px", borderRadius: "12px", background: "#fbf3e0" }} data-testid="gift-banner">
          <span style={{ fontSize: "24px" }}>🎁</span>
          <span style={{ flex: 1, fontSize: "14px" }}>
            За отзыв о заказе {giftable.number} получите <b>{giftable.bath.reviewGift === "discount10" ? "скидку 10 %" : "веники в подарок"}</b> на следующую баню этого владельца{owners.find((u) => u.id === giftable.bath.ownerId)?.name ? ` (${owners.find((u) => u.id === giftable.bath.ownerId)?.name})` : ""}.
          </span>
          <a className="pbtn" href={`/account/orders/${giftable.id}#review`}>
            Оставить отзыв
          </a>
        </div>
      )}
    </>
  );
}

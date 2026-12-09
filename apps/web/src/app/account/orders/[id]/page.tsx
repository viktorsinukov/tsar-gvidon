import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@gvidon/db";
import { canReportNoDelivery, sanitizeKit } from "@gvidon/shared";
import { NoDelivery, Replacements } from "@/components/orders/BreachActions";
import { replacementsFor } from "@/server/breach";
import { actRights, actsFor, autoAcceptPickups } from "@/server/acts";
import { orderFor, orderView } from "@/server/orders";
import { ActsPanel } from "@/components/orders/ActsPanel";
import { currentSession } from "@/server/session";
import { Chat } from "@/components/orders/Chat";
import { Countdown } from "@/components/orders/Countdown";
import { OrderStatus } from "@/components/orders/OrderDetails";
import { ReviewForm } from "@/components/orders/ReviewForm";
import { ClientActions } from "./ClientActions";
import { AskOwner, VideoButton } from "./OrderExtras";
import { dayMon, hm, rub } from "@/lib/format";
import { syncPendingFor } from "@/server/pay/flow";

const ACTIVE = ["confirmed", "in_transit", "at_client", "pickup", "returned", "completed"];

export const metadata: Metadata = { title: "Заказ" };
export const dynamic = "force-dynamic";

export default async function ClientOrder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await currentSession();
  if (!s) redirect(`/login?next=/account/orders/${encodeURIComponent(id)}`);
  await autoAcceptPickups();
  await syncPendingFor(s.userId); // оплата банщика: вернулись со страницы ЮKassa раньше уведомления
  const loaded = await orderFor(id, s.userId);
  if (!loaded || loaded.as !== "client") notFound();
  const v = orderView(loaded);
  const [acts, bath, review] = await Promise.all([
    actsFor(v.id, s.userId),
    prisma.bath.findUnique({ where: { id: v.bath.id }, select: { kit: true } }),
    prisma.review.findUnique({ where: { orderId: v.id }, select: { rating: true, text: true, reply: true } }),
  ]);
  const kit = sanitizeKit(bath?.kit).map((k) => ({ item: k.item, label: k.label }));
  const replacements = v.status === "breached" ? await replacementsFor(v.id, s.userId) : null;
  const handoverSigned = acts.some((a) => a.stage === "handover" && a.status === "signed");
  const noDelivery = !v.selfPickup && !handoverSigned && canReportNoDelivery(v.status, new Date(v.deliveryAt), new Date());
  const [group, video, request, owner] = await Promise.all([
    loaded.order.groupId ? prisma.order.findMany({ where: { groupId: loaded.order.groupId, id: { not: v.id } }, select: { id: true, number: true, orderTotal: true, deposit: true, rentTotal: true, deliveryTotal: true, bath: { select: { title: true } } } }) : Promise.resolve([]),
    prisma.mediaFile.findFirst({ where: { bathId: v.bath.id, kind: "bath_video", status: "ready" }, orderBy: { createdAt: "desc" }, select: { id: true } }),
    prisma.batherRequest.findUnique({ where: { orderId: v.id }, select: { status: true, hours: true, adults: true, kids: true, offers: { where: { status: { in: ["pending", "accepted"] } }, select: { status: true, price: true } } } }),
    prisma.bath.findUnique({ where: { id: v.bath.id }, select: { rules: true } }),
  ]);
  const deliveryAt = new Date(v.deliveryAt);
  const pickupAt = new Date(v.pickupAt);
  const now = new Date();
  const dayOf = deliveryAt.getTime() - now.getTime() < 86_400_000;
  const paid = v.totals.order + group.reduce((a, g) => a + g.orderTotal, 0);
  const deposit = v.totals.deposit + group.reduce((a, g) => a + g.deposit, 0);
  const accepted = request?.offers.find((o) => o.status === "accepted");
  const pending = request?.offers.filter((o) => o.status === "pending").length ?? 0;
  const live = ["confirmed", "in_transit", "at_client", "pickup"].includes(v.status);
  const box = { display: "flex", flexDirection: "column", gap: "4px", padding: "12px 14px", borderRadius: "12px", background: "#ffffff" } as const;
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">
          Заказ {v.number} <span style={{ fontSize: "16px", fontWeight: 600, color: "#5a4a3c" }}>· {v.bath.title}</span>
        </h1>
        <OrderStatus v={v} />
      </div>
      {v.status === "awaiting_confirmation" && (
        <p style={{ margin: 0, padding: "10px 14px", borderRadius: "12px", background: "#f9eeda", color: "#7b5a12", fontWeight: 600 }}>
          Владелец подтвердит заявку — <Countdown until={v.confirmBy} label="осталось" />
        </p>
      )}
      {v.status === "breached" && (
        <p style={{ margin: 0, padding: "10px 14px", borderRadius: "12px", background: "#fbebeb", color: "#8a2c2c" }} data-testid="breach-note">
          {v.cancelReason ? `Заказ сорван: ${v.cancelReason}.` : "Владелец не ответил вовремя, даты освобождены."} Оплата по сорванному заказу не списывается.
        </p>
      )}
      {replacements?.replacedBy && (
        <p style={{ margin: 0 }}>
          Вы забронировали замену:{" "}
          <Link href={`/account/orders/${replacements.replacedBy}`} style={{ fontWeight: 700 }} data-testid="replacement-link">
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

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(420px, 100%), 1fr))", gap: "16px", alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "16px", minWidth: 0 }}>
          <section className="card" aria-label="Когда и куда">
            <h2>Когда и куда</h2>
            <div className="grid3">
              <div style={box}>
                <span className="tag">ПРИВЕЗУТ</span>
                <strong style={{ fontSize: "18px" }}>
                  {dayMon(deliveryAt)}, {hm(deliveryAt)}
                </strong>
                <span className="muted" style={{ fontSize: "14px" }}>
                  окно {hm(new Date(deliveryAt.getTime() - 30 * 60_000))}–{hm(new Date(deliveryAt.getTime() + 60 * 60_000))}
                </span>
              </div>
              <div style={box}>
                <span className="tag">ЗАБЕРУТ</span>
                <strong style={{ fontSize: "18px" }}>
                  {dayMon(pickupAt)}, {hm(pickupAt)}
                </strong>
                <span className="muted" style={{ fontSize: "14px" }}>
                  сдать чистой
                </span>
              </div>
              <div style={box}>
                <span className="tag">{v.selfPickup ? "САМОВЫВОЗ" : "АДРЕС"}</span>
                <strong style={{ fontSize: "18px" }}>{v.addressText}</strong>
                {v.comment && (
                  <span className="muted" style={{ fontSize: "14px" }}>
                    {v.comment}
                  </span>
                )}
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px", padding: "12px 14px", borderRadius: "12px", background: "#ffffff", fontSize: "14px" }} data-testid="counterpart">
              <span style={{ fontSize: "18px" }}>{v.counterpart.revealed ? "📞" : "📵"}</span>
              <span style={{ flex: 1 }}>
                Владелец: {v.counterpart.name}, {v.counterpart.phone}
                {!v.counterpart.revealed && (
                  <>
                    {" "}
                    — телефон откроется за 3 ч до доставки (<b>{dayMon(new Date(deliveryAt.getTime() - 3 * 3_600_000))} в {hm(new Date(deliveryAt.getTime() - 3 * 3_600_000))}</b>). До этого пишите в чат.
                  </>
                )}
              </span>
              <a href="#chat" style={{ fontWeight: 800 }}>
                Чат
              </a>
            </div>
          </section>

          {!["cancelled", "breached"].includes(v.status) && (
            <section className="card" aria-label="Когда баню привезут">
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "8px" }}>
                <h2>Когда баню привезут</h2>
                <span className="muted" style={{ fontSize: "14px" }}>
                  {dayOf ? "сегодня" : "откроется в день доставки"}
                </span>
              </div>
              <div className="grid3">
                <div style={box}>
                  <strong style={{ fontSize: "14px" }}>1. Приёмка с фото</strong>
                  <span className="muted" style={{ fontSize: "14px" }}>
                    Владелец снимает баню снаружи и внутри — это акт. Заметили повреждение — отметьте сразу.
                  </span>
                  <a href="#acts" className="pbtn line" style={{ minHeight: "44px", pointerEvents: live ? "auto" : "none", opacity: live ? 1 : 0.5 }}>
                    К акту приёмки
                  </a>
                </div>
                <div style={box}>
                  <strong style={{ fontSize: "14px" }}>2. Видеоинструкция</strong>
                  <span className="muted" style={{ fontSize: "14px" }}>
                    Как растопить печь, вода, свет, купель — по главам.
                  </span>
                  <VideoButton url={video ? `/api/media/${video.id}` : null} open={dayOf || live} />
                </div>
                <div style={box}>
                  <strong style={{ fontSize: "14px" }}>3. Продлить</strong>
                  <span className="muted" style={{ fontSize: "14px" }}>
                    На час или сутки, если баня свободна после вас. Владелец подтвердит в чате.
                  </span>
                  <AskOwner orderId={v.id} label="Продлить" text="Прошу продлить аренду, если баня свободна после нас. Подскажите, на сколько можно и сколько это будет стоить." enabled={live} testId="ask-extend" />
                </div>
              </div>
            </section>
          )}

          {(v.status === "awaiting_confirmation" || v.status === "confirmed") && (
            <section className="card" style={{ background: "#ffffff", border: "1px solid #e6e0d6" }} id="cancel" aria-label="Отмена">
              <h2>Отмена</h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(160px, 100%), 1fr))", borderRadius: "12px", overflow: "hidden", fontSize: "14px" }} data-testid="cancel-scale">
                <div style={{ padding: "10px 12px", background: "#e5f4e4" }}>
                  <b>до {dayMon(new Date(v.schedule.freeUntil))}, {hm(new Date(v.schedule.freeUntil))}</b>
                  <br />
                  вернём всё
                </div>
                <div style={{ padding: "10px 12px", background: "#f9eeda" }}>
                  <b>
                    {hm(new Date(v.schedule.freeUntil))} – {hm(new Date(v.schedule.midUntil))}
                  </b>
                  <br />
                  удержим 15 % · {rub(v.schedule.midRetained)}
                </div>
                <div style={{ padding: "10px 12px", background: "#fbebeb" }}>
                  <b>после {hm(new Date(v.schedule.midUntil))}</b>
                  <br />
                  удержим 30 % · {rub(v.schedule.lateRetained)}
                </div>
              </div>
              <span className="muted" style={{ fontSize: "14px" }}>
                {v.status === "awaiting_confirmation" ? "Пока владелец не подтвердил — отмена бесплатна." : now < new Date(v.schedule.freeUntil) ? "Сейчас отмена бесплатная." : "Удержание — по шкале выше на момент отмены."} Залог разморозим в любом случае.
              </span>
              {v.canCancel && <ClientActions orderId={v.id} confirmed={v.status === "confirmed"} />}
            </section>
          )}

          {ACTIVE.includes(v.status) && (
            <div id="acts">
              <ActsPanel orderId={v.id} as="client" status={v.status} rights={actRights(loaded.order, s.userId)} kit={kit} acts={acts} />
            </div>
          )}
          {v.status === "completed" && !review && (
            <div id="review">
              <ReviewForm orderId={v.id} />
            </div>
          )}
          {review && (
            <section className="card" data-testid="my-review" aria-label="Ваш отзыв">
              <span style={{ color: "#c9962f", letterSpacing: "2px" }}>{"★".repeat(review.rating)}</span>
              {review.text && <p style={{ margin: 0 }}>{review.text}</p>}
              {review.reply && <p style={{ margin: 0, color: "#5a4a3c" }}>Ответ владельца: {review.reply}</p>}
            </section>
          )}
          {!["cancelled", "breached"].includes(v.status) && (
            <div id="chat">
              <Chat orderId={v.id} />
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "16px", minWidth: 0 }}>
          <section className="card" aria-label="Состав и оплата">
            <h2>Состав и оплата</h2>
            <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "1fr auto", gap: "8px 16px", fontSize: "14px" }} data-testid="order-lines">
              {v.lines
                .filter((l) => l.total > 0 || !l.title.startsWith("Банщик"))
                .map((l, i) => (
                  <div key={i} style={{ display: "contents" }}>
                    <dt style={{ margin: 0 }}>
                      {l.title}
                      {l.qty > 1 ? ` × ${l.qty}` : ""}
                    </dt>
                    <dd style={{ margin: 0, textAlign: "right" }}>{rub(l.total)}</dd>
                  </div>
                ))}
              {group.map((g) => (
                <div key={g.id} style={{ display: "contents" }}>
                  <dt style={{ margin: 0 }}>
                    {g.bath.title} · аренда + доставка <span className="muted">(заказ {g.number})</span>
                  </dt>
                  <dd style={{ margin: 0, textAlign: "right" }}>{rub(g.orderTotal)}</dd>
                </div>
              ))}
              <dt style={{ margin: 0, paddingTop: "10px", borderTop: "1px solid #e6e0d6", fontWeight: 800, fontSize: "18px" }}>{["cancelled", "breached"].includes(v.status) ? "Итого" : "Оплачено"}</dt>
              <dd style={{ margin: 0, paddingTop: "10px", borderTop: "1px solid #e6e0d6", fontWeight: 800, fontSize: "18px", textAlign: "right" }}>{rub(paid)}</dd>
              <dt style={{ margin: 0, color: "#3e6a4a", fontWeight: 700 }}>Залог заморожен</dt>
              <dd style={{ margin: 0, color: "#3e6a4a", fontWeight: 700, textAlign: "right" }}>{rub(deposit)}</dd>
              {request && (
                <>
                  <dt style={{ margin: 0, color: "#7b3f22", fontWeight: 700 }}>
                    Банщик · {request.hours} ч, {request.adults} взр.{request.kids ? `, ${request.kids} дет.` : ""}
                  </dt>
                  <dd style={{ margin: 0, color: "#7b3f22", fontWeight: 700, textAlign: "right" }}>{accepted ? `оплачено ${rub(accepted.price)}` : request.status === "open" ? (pending ? "выберите предложение" : "ждём предложений") : "—"}</dd>
                </>
              )}
            </dl>
            {request && (
              <a className="pbtn" href="/account/bather" style={{ minHeight: "48px" }}>
                {accepted ? "Банщик выбран — детали" : "Посмотреть предложения банщиков"}
              </a>
            )}
            <AskOwner orderId={v.id} label="Добавить допы к заказу" text="Хочу добавить допы к заказу. Что можете привезти вместе с баней и сколько это будет стоить?" enabled={live || v.status === "awaiting_confirmation"} testId="ask-extras" />
          </section>
          <section className="card" aria-label="Документы">
            <h2>Документы</h2>
            <span style={{ fontSize: "14px" }}>
              <a href={`/account/orders/${v.id}/receipt`}>Чек</a> · <a href="/legal/offer-client">Оферта</a> · {owner?.rules ? <a href={`/baths/${v.bath.id}#rules`}>Правила бани</a> : "Правила бани"} · <a href="#acts">Акт приёмки</a>
              {acts.some((a) => a.stage === "handover" && a.status === "signed") ? "" : " (после доставки)"}
            </span>
          </section>
        </div>
      </div>
    </>
  );
}

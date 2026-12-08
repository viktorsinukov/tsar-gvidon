import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { clientRequests } from "@/server/bathers";
import { currentSession } from "@/server/session";
import { dayMon, rub } from "@/lib/format";
import { ChoiceActions, HealthForm, OfferActions } from "./BatherClient";

export const metadata: Metadata = { title: "Банщик к заказу" };
export const dynamic = "force-dynamic";

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}

/** Прототип «7.2 Банщик к заказу»: анкета здоровья, предложения мастеров с ценой, выбор и оплата внутри сервиса. */
export default async function ClientBather() {
  const s = await currentSession();
  if (!s) redirect("/login?next=/account/bather");
  const requests = await clientRequests(s.userId);
  if (requests.length === 0)
    return (
      <>
        <h1 className="ch">Банщик</h1>
        <p className="muted">
          Заявок на банщика пока нет. Её можно оставить в карточке бани — вкладка «Банщик» в корзине.{" "}
          <a href="/search" style={{ fontWeight: 800 }}>
            Найти баню
          </a>
        </p>
      </>
    );
  return (
    <>
      {requests.map((r) => {
        const accepted = r.offers.find((o) => o.status === "accepted");
        const visible = accepted ? [accepted] : r.offers;
        return (
          <section key={r.id} style={{ display: "flex", flexDirection: "column", gap: "16px" }} aria-label={`Банщик к заказу ${r.order?.number ?? ""}`} data-testid="bather-request">
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
              <h1 className="ch">Банщик к заказу {r.order?.number}</h1>
              <span className="pill wait">
                заявка: {r.hours} ч · {r.adults} {plural(r.adults, "взрослый", "взрослых", "взрослых")} · {r.kids} {plural(r.kids, "ребёнок", "детей", "детей")}
              </span>
            </div>
            <div className="card" style={{ flexDirection: "row", alignItems: "flex-start", gap: "12px", padding: "14px 18px" }}>
              <span style={{ fontSize: "20px" }}>ℹ️</span>
              <span style={{ fontSize: "14px", lineHeight: "20px" }}>
                {r.status === "cancelled"
                  ? "Заказ бани отменён — заявка на банщика закрыта, оплата за мастера вернулась."
                  : r.status === "done"
                    ? "Парение состоялось. Оставьте отзыв мастеру — это помогает другим гостям."
                    : accepted
                      ? `Мастер выбран и оплачен. Парение — ${dayMon(r.at)}. Детали обсудите в чате внутри сервиса.`
                      : r.offers.length
                        ? "Мастера увидели вашу заявку и прислали свои цены. Сравните, задайте вопросы в чате внутри сервиса и выберите одного — оплата здесь же. Телефонов и оплаты напрямую нет."
                        : "Мы разослали заявку мастерам рядом. Как только кто-то пришлёт цену — покажем здесь и пришлём уведомление."}
              </span>
            </div>
            {(r.status === "open" || r.status === "accepted") && <HealthForm requestId={r.id} guests={r.health} count={r.adults + r.kids} editable />}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(400px, 100%), 1fr))", gap: "16px" }}>
              {visible.map((o) => (
                <article key={o.id} className="card" style={{ background: o.status === "accepted" ? "#fbf3e0" : "#f6f3ee", border: o.status === "accepted" ? "1.5px solid #c9962f" : 0 }} data-testid="bather-offer">
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "14px", alignItems: "center" }}>
                    <div className="ph" style={{ width: "70px", height: "70px", borderRadius: "50%", flex: "none" }}>
                      ФОТО
                    </div>
                    <div style={{ flex: "1 1 200px", display: "flex", flexDirection: "column", gap: "2px" }}>
                      <strong style={{ fontSize: "20px" }}>{o.name}</strong>
                      <span className="muted" style={{ fontSize: "14px" }}>
                        {o.profile?.title ?? "Банщик"} · {o.profile?.experienceYears ?? 1} {plural(o.profile?.experienceYears ?? 1, "год", "года", "лет")}
                      </span>
                      <span style={{ fontSize: "14px" }}>{o.rating ? `★ ${o.rating.avg.toLocaleString("ru-RU")} · ${o.rating.count} ${plural(o.rating.count, "отзыв", "отзыва", "отзывов")}` : "новый мастер — пока без отзывов"}</span>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <strong style={{ fontSize: "28px" }}>{rub(o.price)}</strong>
                      <br />
                      <span className="muted" style={{ fontSize: "12px" }}>
                        за всё, с выездом
                      </span>
                    </div>
                  </div>
                  {o.includes.length > 0 && (
                    <div>
                      <span className="tag">ЧТО ВХОДИТ</span>
                      <ul style={{ margin: "4px 0 0", padding: 0, listStyle: "none", fontSize: "14px", lineHeight: "22px" }}>
                        {o.includes.map((x) => (
                          <li key={x}>✓ {x}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {o.message && (
                    <div style={{ padding: "10px 12px", borderRadius: "12px", background: "#ffffff" }}>
                      <span className="tag">СООБЩЕНИЕ МАСТЕРА</span>
                      <p style={{ margin: "2px 0 0", fontSize: "14px" }}>{o.message}</p>
                    </div>
                  )}
                  <OfferActions requestId={r.id} offerId={o.id} batherId={o.batherId} price={rub(o.price)} name={o.name} state={r.status !== "open" && o.status === "pending" ? "closed" : o.status === "withdrawn" ? "closed" : o.status} />
                  {o.status === "accepted" && <ChoiceActions requestId={r.id} offerId={o.id} done={r.status === "done"} reviewed={Boolean(o.review)} />}
                  {o.review && (
                    <span style={{ fontSize: "14px" }} data-testid="bather-my-review">
                      Ваш отзыв: <span style={{ color: "#c9962f" }}>{"★".repeat(o.review.rating)}</span> {o.review.text}
                    </span>
                  )}
                </article>
              ))}
            </div>
            <span className="muted" style={{ fontSize: "14px" }}>
              Предложения действуют до {dayMon(r.expiresAt)}. Если не выберете — заявка закроется, деньги не спишутся. Правила отмены банщика — те же, что у бани.
            </span>
          </section>
        );
      })}
    </>
  );
}

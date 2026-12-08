import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { brandItem, TARIFF_INFO } from "@gvidon/shared";
import { requireOwner } from "@/server/owner";
import { TelegramCard } from "@/components/owner/TelegramCard";
import { BrandToggle, NewBookingCard } from "@/components/owner/SummaryClient";
import { telegramEnabled } from "@/server/telegram";
import { ownerSummary, type CellKind } from "@/server/ownerSummary";
import { ownerBrand } from "@/server/brand";
import { dayMon, hm, rub } from "@/lib/format";

export const metadata: Metadata = { title: "Кабинет владельца" };

const CELL: Record<CellKind, { bg: string; t: string }> = {
  platform: { bg: "#15263b", t: "Бронь через платформу" },
  outside: { bg: "#9a5b34", t: "Занято вне платформы" },
  awaiting: { bg: "#c9962f", t: "Ждёт подтверждения" },
  free: { bg: "#e2e5ea", t: "Свободно" },
};

const MONTH_NOM = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
const SUMMARY_BRAND = ["pool", "kupel", "lamzak", "sofa"];

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}

/** Прототип «5.0 Кабинет владельца — Сводка». */
export default async function OwnerHome() {
  const owner = await requireOwner();
  if (!owner) return null;
  const userId = owner.session.userId;
  const [sum, brand, tgLinked] = await Promise.all([ownerSummary(userId), ownerBrand(userId), prisma.telegramChat.count({ where: { userId } }).then((n) => n > 0)]);
  const info = TARIFF_INFO[sum.tariff];
  const fresh = sum.awaiting[0];
  const monthName = MONTH_NOM[new Date(sum.monthStart.getTime() + 3 * 3_600_000).getUTCMonth()] ?? "";
  const first = sum.days[0];
  const last = sum.days[sum.days.length - 1];

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Сводка</h1>
        <span style={{ fontSize: "14px", color: "#5a4a3c" }} data-testid="owner-tariff">
          Тариф: {sum.tariff === "brand" ? "бренд «Царь Гвидон»" : `«${info.title}»`}, комиссия {info.commission}
        </span>
      </div>

      {!sum.hasBaths && (
        <section className="card">
          <h2>Добавьте первую баню</h2>
          <p style={{ margin: 0 }} className="muted">
            Четыре шага: основное и цены, что внутри, комплект, правила и доставка. Затем — модерация и публикация.
          </p>
          <a href="/owner/baths?new=1" className="pbtn dark" style={{ alignSelf: "flex-start" }}>
            + Добавить баню
          </a>
        </section>
      )}

      {fresh && (
        <div data-testid="awaiting" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <NewBookingCard
            id={fresh.id}
            number={fresh.number}
            title={fresh.bath.title}
            until={fresh.confirmBy.toISOString()}
            details={[
              `${dayMon(fresh.deliveryAt)} ${hm(fresh.deliveryAt)} → ${dayMon(fresh.pickupAt)} ${hm(fresh.pickupAt)}`,
              fresh.selfPickup ? "самовывоз" : fresh.addressText.split(",")[0],
              ...fresh.extras.slice(0, 3),
              `вам ${rub(fresh.toOwner)}`,
            ].join(" · ")}
          />
          {sum.awaiting.length > 1 && (
            <a href="/owner/orders" style={{ fontSize: "14px", fontWeight: 700 }}>
              Ещё {sum.awaiting.length - 1} {plural(sum.awaiting.length - 1, "заявка ждёт", "заявки ждут", "заявок ждут")} ответа →
            </a>
          )}
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: "16px" }} data-testid="owner-kpi">
        <a href="/owner/payouts" className="kpi" style={{ textDecoration: "none" }}>
          <span>ВЫРУЧКА, {monthName.toUpperCase()}</span>
          <strong data-testid="kpi-period">{rub(sum.month.total)}</strong>
          <small>после комиссии</small>
        </a>
        <a href="/owner/calendar" className="kpi" style={{ textDecoration: "none" }}>
          <span>ЗАГРУЗКА</span>
          <strong data-testid="kpi-load">
            {sum.loadDays} из {sum.monthDays} {plural(sum.monthDays, "дня", "дней", "дней")}
          </strong>
          <small>по всем баням</small>
        </a>
        <a href="/owner/payouts" className="kpi" style={{ textDecoration: "none" }}>
          <span>БЛИЖАЙШАЯ ВЫПЛАТА</span>
          <strong data-testid="kpi-payout">{rub(sum.nextPayout.amount)}</strong>
          <small>{dayMon(sum.nextPayout.at)}</small>
        </a>
        <a href="/owner/reviews" className="kpi" style={{ textDecoration: "none" }}>
          <span>РЕЙТИНГ</span>
          <strong>{sum.rating ? `★ ${sum.rating.toLocaleString("ru-RU")}` : "—"}</strong>
          <small>
            {sum.reviewCount} {plural(sum.reviewCount, "отзыв", "отзыва", "отзывов")}
          </small>
        </a>
      </div>

      {sum.calendar.length > 0 && first && last && (
        <section style={{ padding: "20px", borderRadius: "14px", background: "#f4f5f7", display: "flex", flexDirection: "column", gap: "14px" }} aria-label="Календарь бань" data-testid="summary-calendar">
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
            <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 800 }}>Календарь · {dayMon(first).split(" ")[0]}–{dayMon(last)}</h2>
            <a href="/owner/calendar" style={{ display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 18px", borderRadius: "12px", background: "#9a5b34", color: "#f4f5f7", font: "800 14px var(--font-manrope)", textDecoration: "none" }}>
              Отметить «занято»
            </a>
          </div>
          <div style={{ overflowX: "auto" }}>
            <div style={{ display: "grid", gridTemplateColumns: "200px repeat(14, minmax(36px, 1fr))", gap: "4px", minWidth: "760px", alignItems: "center" }}>
              <span />
              {sum.days.map((d) => {
                const wd = new Date(d.getTime() + 3 * 3_600_000).getUTCDay();
                return (
                  <span key={d.toISOString()} style={{ textAlign: "center", fontSize: "12px", fontWeight: 700, color: wd === 0 || wd === 6 ? "#7b3f22" : "#5a4a3c" }}>
                    {dayMon(d).split(" ")[0]}
                  </span>
                );
              })}
              {sum.calendar.map((r) => (
                <div key={r.id} style={{ display: "contents" }} data-testid="calendar-row">
                  <span style={{ fontSize: "14px", fontWeight: 700, paddingRight: "8px" }}>{r.title}</span>
                  {r.cells.map((c, i) => (
                    <span key={i} style={{ height: "40px", borderRadius: "6px", background: CELL[c].bg }} title={CELL[c].t} data-cell={c} />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "18px", fontSize: "13px", color: "#5a4a3c" }}>
            {(["platform", "outside", "awaiting", "free"] as const).map((k) => (
              <span key={k}>
                <span style={{ display: "inline-block", width: "12px", height: "12px", borderRadius: "3px", background: CELL[k].bg }} /> {CELL[k].t.toLowerCase()}
              </span>
            ))}
          </div>
        </section>
      )}

      <section style={{ padding: "20px", borderRadius: "14px", background: "#ffffff", border: "2px solid #c9962f", display: "flex", flexDirection: "column", gap: "14px" }} aria-label="Фирменные допы" data-testid="summary-brand">
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "12px" }}>
          <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 800 }}>
            <a href="/owner/brand" style={{ textDecoration: "none" }}>
              Фирменные допы «Царь Гвидон»
            </a>
          </h2>
          <span style={{ fontSize: "13px", color: "#5a4a3c" }}>Купленное у нас — клиенты видят и бронируют вместе с баней</span>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", fontSize: "13px" }}>
          {["Покупаете инвентарь в нашем магазине", "Он привязывается к вашей бане по номеру с бирки", "Ставите свою цену аренды и количество", "У клиента появляется вкладка «★ Фирменные»"].map((t, i) => (
            <span key={t} style={{ padding: "6px 10px", borderRadius: "8px", background: "#f4f5f7" }}>
              <b>{i + 1}.</b> {t}
            </span>
          ))}
        </div>
        <div className="brand-grid">
          {SUMMARY_BRAND.map((code) => {
            const row = brand.rows.find((r) => r.item.code === code);
            const item = brandItem(code);
            if (!row || !item) return null;
            const s = row.stock?.status ?? null;
            const own = !!s;
            const on = s === "placed";
            const ready = s === "placed" || s === "hidden" || s === "arrived";
            return (
              <div key={code} style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "12px", borderRadius: "12px", background: own ? "#fbf3e0" : "#f4f5f7", border: `1.5px solid ${own ? "#c9962f" : "#e2e5ea"}` }}>
                <div className="ph" style={{ height: "80px", borderRadius: "8px" }}>
                  {item.tag}
                </div>
                <strong style={{ fontSize: "15px" }}>{item.title}</strong>
                <span style={{ fontSize: "12px", color: "#5a4a3c" }}>{item.branding}</span>
                <span style={{ fontSize: "12px", fontWeight: 800, color: own ? (on ? "#3e6a4a" : "#7b3f22") : "#6f6a64" }}>
                  {own ? (on ? "✓ Куплено · клиенты видят" : ready ? "Куплено · скрыто от клиентов" : "Куплено · ждём поставку") : "Не куплено"}
                </span>
                {own ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span>Цена для клиента</span>
                      <strong>{row.stock?.rent ? `${rub(row.stock.rent)} / аренда` : "в комплекте"}</strong>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span>В наличии</span>
                      <strong>{row.stock?.qty} шт</strong>
                    </div>
                    <BrandToggle code={code} title={item.title} placed={on} enabled={brand.brandTariff && ready} />
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <span style={{ fontSize: "12px", color: "#5a4a3c" }}>Клиенты не увидят эту позицию, пока вы не купите её у нас.</span>
                    <a href="/owner/brand" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "40px", borderRadius: "8px", background: brand.brandTariff ? "#c9962f" : "#e2e5ea", color: "#15263b", font: "800 13px var(--font-manrope)", textDecoration: "none" }}>
                      Купить · {rub(item.price)}
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section style={{ padding: "20px", borderRadius: "14px", background: "#f4f5f7", display: "flex", flexDirection: "column", gap: "10px" }} aria-label="Доставки на сегодня" data-testid="upcoming">
        <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 800 }}>{sum.isToday ? `Сегодня, ${dayMon(new Date())}` : "Ближайшие выезды"}</h2>
        {sum.today.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: "14px" }}>
            Подтверждённых заказов пока нет.
          </p>
        ) : (
          sum.today.map((e, i) => (
            <div key={`${e.orderId}-${e.kind}`} style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center", fontSize: "14px", padding: "10px 0", borderBottom: i < sum.today.length - 1 ? "1px solid #e2e5ea" : 0 }}>
              <strong style={{ minWidth: "60px" }}>{sum.isToday ? hm(e.at) : `${dayMon(e.at)} ${hm(e.at)}`}</strong>
              <span style={{ flex: "1 1 260px" }}>
                {e.kind === "delivery" ? "Доставка" : "Забор"} · {e.bath} · {e.place} · №{e.number}
              </span>
              {e.kind === "pickup" && e.status === "returned" ? (
                <>
                  <span style={{ color: "#3e6a4a", fontWeight: 700 }}>Клиент сдал, акт с фото</span>
                  <a href={`/owner/orders/${e.orderId}`} style={{ fontWeight: 700 }}>
                    Принять баню
                  </a>
                </>
              ) : (
                <>
                  <span style={{ color: "#5a4a3c" }}>{e.partner ? "Везёт водитель-партнёр" : "Везёте сами"}</span>
                  <a href={`/owner/orders/${e.orderId}`} style={{ fontWeight: 700 }}>
                    Маршрут
                  </a>
                </>
              )}
            </div>
          ))
        )}
      </section>

      <TelegramCard linked={tgLinked} enabled={telegramEnabled()} />
    </>
  );
}

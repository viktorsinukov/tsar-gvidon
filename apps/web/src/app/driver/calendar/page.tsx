import type { Metadata } from "next";
import { myTrips, requireDriver } from "@/server/drivers";
import { hm, rub } from "@/lib/format";
import { mskDay } from "@/lib/when";
import { OsmMap } from "@/components/map/OsmMap";

export const metadata: Metadata = { title: "Календарь и маршруты" };

const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const MONTHS_IN = ["ЯНВАРЕ", "ФЕВРАЛЕ", "МАРТЕ", "АПРЕЛЕ", "МАЕ", "ИЮНЕ", "ИЮЛЕ", "АВГУСТЕ", "СЕНТЯБРЕ", "ОКТЯБРЕ", "НОЯБРЕ", "ДЕКАБРЕ"];
const WD = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"];
const WD_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

/** Прототип «8.7 Календарь и маршруты»: месяц с доставками ▲ и заборами ▼, итоги месяца, маршрут выбранного дня. */
export default async function DriverCalendar({ searchParams }: { searchParams: Promise<{ m?: string; d?: string }> }) {
  const d = await requireDriver();
  if (!d) return null;
  const sp = await searchParams;
  const trips = (await myTrips(d.session.userId)).filter((t) => t.status === "assigned" || t.status === "done");
  const today = mskDay(new Date());
  const next = trips.find((t) => t.status === "assigned" && mskDay(new Date(t.at)) >= today);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? "") ? sp.d! : next ? mskDay(new Date(next.at)) : today;
  const month = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : day.slice(0, 7);
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const nextM = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  const inMonth = trips.filter((t) => mskDay(new Date(t.at)).startsWith(month));
  const byDay = new Map<string, typeof trips>();
  for (const t of inMonth) byDay.set(mskDay(new Date(t.at)), [...(byDay.get(mskDay(new Date(t.at))) ?? []), t]);
  const del = inMonth.filter((t) => t.leg === "delivery").length;
  const pick = inMonth.length - del;
  const km = inMonth.reduce((s, t) => s + (t.km ?? 0), 0);
  const money = inMonth.reduce((s, t) => s + t.net, 0);
  const activeDays = new Set(inMonth.map((t) => mskDay(new Date(t.at)))).size;
  const route = trips.filter((t) => mskDay(new Date(t.at)) === day);
  const points = route.flatMap((t) => (t.leg === "delivery" ? [t.base, t.addr] : [t.addr, t.base])).filter((p): p is { lat: number; lng: number } => Boolean(p));
  const dedup = points.filter((p, i) => i === 0 || p.lat !== points[i - 1]!.lat || p.lng !== points[i - 1]!.lng);
  const nav = dedup.length >= 2 ? `https://yandex.ru/maps/?rtext=${dedup.map((p) => `${p.lat},${p.lng}`).join("~")}&rtt=auto` : null;
  const dayDate = new Date(`${day}T12:00:00+03:00`);
  const cells = [...Array.from({ length: lead }, () => null), ...Array.from({ length: daysIn }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Календарь и маршруты</h1>
        <span style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 800 }}>
          <a href={`/driver/calendar?m=${prev}`} aria-label="Предыдущий месяц" className="pill" style={{ textDecoration: "none" }}>
            ‹
          </a>
          <span data-testid="driver-month">
            {MONTHS[m - 1]} {y}
          </span>
          <a href={`/driver/calendar?m=${nextM}`} aria-label="Следующий месяц" className="pill" style={{ textDecoration: "none" }}>
            ›
          </a>
        </span>
      </div>
      <div className="grid4">
        <div className="kpi">
          <span>ДОСТАВОК В {MONTHS_IN[m - 1]}</span>
          <strong>{del}</strong>
        </div>
        <div className="kpi">
          <span>ЗАБОРОВ</span>
          <strong>{pick}</strong>
        </div>
        <div className="kpi">
          <span>КИЛОМЕТРОВ</span>
          <strong>{km.toLocaleString("ru-RU")}</strong>
          <small>{activeDays ? `в среднем ${Math.round(km / activeDays)} км в день` : "рейсов нет"}</small>
        </div>
        <div className="kpi">
          <span>ЗАРАБОТОК ЗА МЕСЯЦ</span>
          <strong>{rub(money)}</strong>
          <small>по плану рейсов</small>
        </div>
      </div>
      <div data-testid="driver-calendar" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        <section className="card" style={{ overflowX: "auto" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(44px, 1fr))", gap: "4px", minWidth: "320px" }} data-testid="driver-month-grid">
            {WD.map((w) => (
              <span key={w} style={{ textAlign: "center", font: "800 11px var(--font-manrope)", color: "#6f6a64", padding: "4px 0" }}>
                {w}
              </span>
            ))}
            {cells.map((c, i) => {
              if (!c) return <span key={`x${i}`} />;
              const list = byDay.get(c) ?? [];
              const nd = list.filter((t) => t.leg === "delivery").length;
              const np = list.length - nd;
              const on = c === day;
              const past = c < today;
              return (
                <a
                  key={c}
                  href={`/driver/calendar?m=${month}&d=${c}`}
                  aria-label={`${Number(c.slice(8))} ${MONTHS_GEN[m - 1]}${list.length ? `: ${list.length} рейс.` : ""}`}
                  style={{ display: "flex", flexDirection: "column", gap: "2px", minHeight: "64px", padding: "6px", borderRadius: "12px", textDecoration: "none", background: on ? "#15263b" : past ? "#f6f3ee" : "#ffffff", color: on ? "#f3e9d8" : past ? "#6f6a64" : "#15263b", border: `1.5px solid ${on ? "#15263b" : "#efeae2"}`, fontSize: "12px" }}
                >
                  <strong style={{ fontSize: "14px" }}>{Number(c.slice(8))}</strong>
                  {nd > 0 && <span style={{ color: on ? "#f3e9d8" : "#2f5d50" }}>▲ {nd} дост.</span>}
                  {np > 0 && <span style={{ color: on ? "#f3e9d8" : "#7b5a12" }}>▼ {np} заб.</span>}
                </a>
              );
            })}
          </div>
          <p className="muted" style={{ fontSize: "12px", margin: "10px 0 0" }}>
            ▲ доставка · ▼ забор · серым — прошедшие дни
          </p>
        </section>
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: "12px" }} data-testid="driver-day">
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <h2 style={{ margin: 0 }}>
              {WD_SHORT[dayDate.getUTCDay()]}, {Number(day.slice(8))} {MONTHS_GEN[Number(day.slice(5, 7)) - 1]} · маршрут
            </h2>
            {nav && (
              <a className="pbtn dark" href={nav} target="_blank" rel="noopener noreferrer" data-testid="day-navigator">
                В навигатор
              </a>
            )}
          </div>
          {route.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              В этот день рейсов нет.
            </p>
          ) : (
            <>
              <div className="grid4">
                <div className="kpi">
                  <span>ДОСТАВКИ</span>
                  <strong>{route.filter((t) => t.leg === "delivery").length}</strong>
                </div>
                <div className="kpi">
                  <span>ЗАБОРЫ</span>
                  <strong>{route.filter((t) => t.leg === "pickup").length}</strong>
                </div>
                <div className="kpi">
                  <span>МАРШРУТ</span>
                  <strong>{route.reduce((s, t) => s + (t.km ?? 0), 0)} км</strong>
                </div>
                <div className="kpi">
                  <span>ЗА ДЕНЬ</span>
                  <strong>{rub(route.reduce((s, t) => s + t.net, 0))}</strong>
                </div>
              </div>
              <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "6px" }}>
                {route.map((t) => (
                  <li key={t.tripId}>
                    <a href={`/driver/trips/${t.orderId}`} style={{ display: "grid", gridTemplateColumns: "56px 1fr auto", gap: "12px", alignItems: "center", padding: "10px 12px", borderRadius: "12px", background: t.status === "done" ? "#f6f3ee" : "#ffffff", border: "1.5px solid #efeae2", textDecoration: "none", color: "#15263b" }}>
                      <strong>{hm(new Date(t.at))}</strong>
                      <span style={{ display: "flex", flexDirection: "column" }}>
                        <span>{t.leg === "delivery" ? t.address : t.returnTo}</span>
                        <small className="muted">
                          {t.leg === "delivery" ? "ДОСТАВКА" : "ЗАБОР"} {t.number} · {t.bathTitle}
                          {t.status === "done" ? " · выполнен" : ""}
                        </small>
                      </span>
                      <span className="muted">{t.km !== null ? `${t.km} км` : "—"}</span>
                    </a>
                  </li>
                ))}
              </ol>
              {dedup.length > 0 && (
                <div style={{ borderRadius: "12px", overflow: "hidden" }}>
                  <OsmMap
                    height={300}
                    testId="day-map"
                    ariaLabel="Карта маршрута дня"
                    route={dedup}
                    markers={[
                      ...route.flatMap((t) => (t.addr ? [{ id: t.tripId, kind: t.leg === "delivery" ? ("delivery" as const) : ("pickup" as const), lat: t.addr.lat, lng: t.addr.lng, caption: `${hm(new Date(t.at))} · ${t.leg === "delivery" ? "доставка" : "забор"} ${t.number}` }] : [])),
                      ...(route[0]?.base ? [{ id: "base", kind: "base" as const, lat: route[0].base.lat, lng: route[0].base.lng, caption: "База бани" }] : []),
                    ]}
                  />
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}

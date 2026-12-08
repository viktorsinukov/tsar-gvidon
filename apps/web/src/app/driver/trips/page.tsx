import type { Metadata } from "next";
import { myTrips, requireDriver } from "@/server/drivers";
import { packingList, packingOf } from "@/server/logistics";
import { navigatorUrl } from "@gvidon/shared";
import { dayMon, hm, rub } from "@/lib/format";
import { driveMinutes, mskDay, untilText } from "@/lib/when";
import { OsmMap } from "@/components/map/OsmMap";

export const metadata: Metadata = { title: "Мои рейсы" };

const TABS = [
  { id: "all", label: "Все" },
  { id: "delivery", label: "Доставки" },
  { id: "pickup", label: "Заборы" },
] as const;

/** Прототипы «8.4 Мои рейсы» и «8.5 Доставка · лист погрузки»: ближайший первым, телефон клиента за 3 ч, лист погрузки владельца. */
export default async function DriverTrips({ searchParams }: { searchParams: Promise<{ f?: string; t?: string }> }) {
  const d = await requireDriver();
  if (!d) return null;
  const sp = await searchParams;
  const trips = await myTrips(d.session.userId);
  const active = trips.filter((t) => t.status === "assigned");
  const done = trips.filter((t) => t.status === "done").reverse();
  const tab = TABS.find((t) => t.id === sp.f)?.id ?? "all";
  const list = active.filter((t) => tab === "all" || t.leg === tab);
  const cur = active.find((t) => t.tripId === sp.t) ?? active.find((t) => t.leg === "delivery") ?? active[0];
  const [groups, packing] = cur ? await Promise.all([packingList(cur.orderId, cur.ownerId), packingOf([cur.orderId])]) : [[], new Map()];
  const checked = new Set(packing.get(cur?.orderId ?? "")?.checked ?? []);
  const items = groups.flatMap((g) => g.items);
  const today = mskDay(new Date());
  const q = (p: { f?: string; t?: string }) => `/driver/trips?${new URLSearchParams({ f: p.f ?? tab, ...(p.t ? { t: p.t } : {}) }).toString()}`;
  const nDel = active.filter((t) => t.leg === "delivery").length;
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "12px" }}>
        <h1 className="ch">Мои рейсы</h1>
        <span className="muted">
          Взятые заказы · {nDel} {nDel === 1 ? "доставка" : "доставки"}, {active.length - nDel} {active.length - nDel === 1 ? "забор" : "забора"}
        </span>
      </div>
      <nav style={{ display: "flex", flexWrap: "wrap", gap: "8px" }} aria-label="Мои рейсы">
        {TABS.map((t) => {
          const on = t.id === tab;
          const n = active.filter((x) => t.id === "all" || x.leg === t.id).length;
          return (
            <a key={t.id} href={q({ f: t.id })} className={on ? "pill navy" : "pill"} style={{ textDecoration: "none", color: on ? "#f3e9d8" : "#15263b" }}>
              {t.label} · {n}
            </a>
          );
        })}
      </nav>
      {active.length === 0 ? (
        <p className="muted">
          Активных рейсов нет. Загляните в <a href="/driver">ленту заказов</a>.
        </p>
      ) : (
        <section className="card" style={{ padding: 0, overflowX: "auto" }}>
          <table className="t" style={{ minWidth: "760px" }} data-testid="my-trips">
            <thead>
              <tr>
                <th>Когда</th>
                <th>Тип</th>
                <th>Баня</th>
                <th>Маршрут</th>
                <th>Клиент</th>
                <th>Статус</th>
                <th className="n">Вам</th>
              </tr>
            </thead>
            <tbody>
              {list.map((t) => {
                const at = new Date(t.at);
                const on = cur?.tripId === t.tripId;
                return (
                  <tr key={t.tripId} data-testid="my-trip" style={on ? { background: "#fbf6ec" } : undefined}>
                    <td>
                      <strong>{mskDay(at) === today ? `СЕГОДНЯ ${hm(at)}` : `${dayMon(at)} ${hm(at)}`}</strong>
                    </td>
                    <td>
                      <span className={t.leg === "delivery" ? "pill navy" : "pill wait"}>
                        {t.leg === "delivery" ? "Доставка" : "Забор"} · {t.number}
                      </span>
                    </td>
                    <td>
                      <a href={`/driver/trips/${t.orderId}`}>{t.bathTitle}</a>
                    </td>
                    <td>
                      {t.leg === "delivery" ? `${t.returnTo} → ${t.address}` : `${t.address} → ${t.returnTo}`}
                      {t.km !== null && <small className="muted"> · {t.km} км</small>}
                    </td>
                    <td>
                      {t.client.name} · 📞 {t.client.revealed ? t.client.phone : "за 3 ч"}
                    </td>
                    <td>
                      <a href={q({ t: t.tripId })} className="pill" style={{ textDecoration: "none" }} aria-label={`Лист погрузки: рейс ${t.number}`}>
                        {untilText(at)}
                      </a>
                    </td>
                    <td className="n">{rub(t.net)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
      <p className="muted" style={{ fontSize: "13px" }}>
        Забор — после окончания аренды. Если клиент продлит аренду, придёт уведомление и время сдвинется. Телефон клиента открывается за 3 часа до доставки.
      </p>
      {cur && (
        <section className="card" data-testid="trip-panel" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <h2>
            {cur.leg === "delivery" ? "Доставка" : "Забор"} {cur.number} · {cur.leg === "delivery" ? "лист погрузки" : "что забрать"}
          </h2>
          <div className="grid3">
            <div className="kpi">
              <span>МАРШРУТ · ЯНДЕКС НАВИГАТОР</span>
              <strong>{cur.leg === "delivery" ? "База → клиент" : "Клиент → база"}</strong>
              <small>{cur.km !== null ? `${cur.km} км · ${driveMinutes(cur.km)} мин` : "адрес без точки на карте"}</small>
            </div>
            <div className="kpi">
              <span>{cur.leg === "delivery" ? "ВЫЕЗД С БАЗЫ" : "БЫТЬ У КЛИЕНТА"}</span>
              <strong>{cur.leg === "delivery" ? hm(new Date(new Date(cur.at).getTime() - ((cur.km !== null ? driveMinutes(cur.km) : 30) + 15) * 60_000)) : hm(new Date(cur.at))}</strong>
              <small>
                {dayMon(new Date(cur.at))} · {cur.leg === "delivery" ? `к ${hm(new Date(cur.at))}` : "после окончания аренды"}
              </small>
            </div>
            <div className="kpi">
              <span>КЛИЕНТ</span>
              <strong>{cur.client.name}</strong>
              <small>📞 {cur.client.revealed ? cur.client.phone : `${cur.client.phone} · откроется за 3 ч`}</small>
            </div>
          </div>
          {cur.base && cur.addr && (
            <div style={{ borderRadius: "12px", overflow: "hidden" }}>
              <OsmMap
                height={260}
                testId="trip-map"
                ariaLabel={`Карта рейса ${cur.number}`}
                markers={[
                  { id: "base", kind: "base", lat: cur.base.lat, lng: cur.base.lng, caption: cur.returnTo },
                  { id: "addr", kind: cur.leg === "delivery" ? "delivery" : "pickup", lat: cur.addr.lat, lng: cur.addr.lng, caption: cur.address },
                ]}
                lines={[{ id: "leg", from: cur.leg === "delivery" ? cur.base : cur.addr, to: cur.leg === "delivery" ? cur.addr : cur.base, label: cur.km !== null ? `${cur.km} км` : undefined, primary: true }]}
              />
            </div>
          )}
          {items.length > 0 && (
            <div data-testid="driver-packing">
              <p style={{ margin: "0 0 6px", font: "800 11px var(--font-manrope)", letterSpacing: ".06em", color: "#5a6472" }}>
                ЛИСТ ПОГРУЗКИ · {items.filter((i) => checked.has(i.key)).length} ИЗ {items.length} · собирает владелец
              </p>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(240px, 100%), 1fr))", gap: "6px" }}>
                {groups.map((g) =>
                  g.items.map((i) => (
                    <li key={i.key} style={{ display: "flex", gap: "8px", alignItems: "center", padding: "8px 10px", borderRadius: "10px", background: g.hot ? "#fbf3e2" : "#f4f5f7" }}>
                      <span aria-label={checked.has(i.key) ? "собрано" : "не собрано"} style={{ width: "20px", height: "20px", flex: "0 0 20px", borderRadius: "6px", display: "grid", placeItems: "center", background: checked.has(i.key) ? "#2f5a3a" : "#ffffff", border: "1.5px solid #c9ced6", color: "#ffffff", fontSize: "12px" }}>
                        {checked.has(i.key) ? "✓" : ""}
                      </span>
                      <span>
                        {i.name}
                        {i.qty && i.qty !== "✓" ? ` ×${i.qty.replace(/ шт$/, "")}` : ""}
                        {i.note && <small className="muted"> · {i.note}</small>}
                      </span>
                    </li>
                  )),
                )}
              </ul>
            </div>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {cur.base && cur.addr && (
              <a className="pbtn dark" href={cur.leg === "delivery" ? navigatorUrl(cur.base, cur.addr) : navigatorUrl(cur.addr, cur.base)} target="_blank" rel="noopener noreferrer">
                В навигатор
              </a>
            )}
            <a className="pbtn" href={`/driver/trips/${cur.orderId}#acts`}>
              {cur.leg === "delivery" ? "Выгрузил — сдать клиенту" : "Принять баню · акт"}
            </a>
            <a className="pbtn line" href={`/driver/trips/${cur.orderId}#withdraw`}>
              Не успеваю — сообщить
            </a>
          </div>
        </section>
      )}
      {done.length > 0 && (
        <section className="card">
          <h2>Завершённые</h2>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "6px" }} data-testid="done-trips">
            {done.map((t) => (
              <li key={t.tripId} style={{ display: "flex", flexWrap: "wrap", gap: "12px", fontSize: "14px" }}>
                <span>
                  №{t.number} · {t.leg === "delivery" ? "доставка" : "забор"} · {t.bathTitle}
                </span>
                <span className="muted">{dayMon(new Date(t.at))}</span>
                <strong style={{ marginLeft: "auto" }}>{rub(t.net)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

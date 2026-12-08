import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { feed, requireDriver } from "@/server/drivers";
import { dayMon, hm, rub } from "@/lib/format";
import { FeedActions } from "@/components/drivers/FeedActions";
import { OsmMap } from "@/components/map/OsmMap";

export const metadata: Metadata = { title: "Лента заказов" };

const LEGS = [
  { id: "all", label: "Все" },
  { id: "delivery", label: "Доставка" },
  { id: "pickup", label: "Забор" },
] as const;

/** Прототип «8.3 Лента заказов»: рейсы в радиусе, сумма за вычетом 10 %, фильтр по типу и «подходят моей машине», «Взять» и своя цена. */
export default async function DriverFeed({ searchParams }: { searchParams: Promise<{ fit?: string; leg?: string }> }) {
  const d = await requireDriver();
  if (!d) return null;
  const sp = await searchParams;
  const onlyFit = sp.fit === "1";
  const leg = LEGS.find((l) => l.id === sp.leg)?.id ?? "all";
  const [all, profile] = await Promise.all([feed(d.session.userId), prisma.driverProfile.findUniqueOrThrow({ where: { userId: d.session.userId }, select: { cityName: true, radiusKm: true, baseLat: true, baseLng: true } })]);
  const items = all.filter((i) => (!onlyFit || i.fits) && (leg === "all" || i.leg === leg));
  const href = (p: { fit?: boolean; leg?: string }) => {
    const q = new URLSearchParams();
    if (p.fit ?? onlyFit) q.set("fit", "1");
    const l = p.leg ?? leg;
    if (l !== "all") q.set("leg", l);
    const s = q.toString();
    return s ? `/driver?${s}` : "/driver";
  };
  return (
    <>
      <h1 className="ch">Лента заказов</h1>
      <nav style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }} aria-label="Фильтр ленты">
        {LEGS.map((l) => {
          const on = l.id === leg;
          const n = all.filter((i) => l.id === "all" || i.leg === l.id).length;
          return (
            <a key={l.id} href={href({ leg: l.id })} className={on ? "pill navy" : "pill"} style={{ textDecoration: "none", color: on ? "#f3e9d8" : "#15263b" }}>
              {l.label}
              {l.id === "all" && n ? ` · ${n}` : ""}
            </a>
          );
        })}
        <a href={href({ fit: !onlyFit })} className={onlyFit ? "pill ok" : "pill"} style={{ textDecoration: "none", marginLeft: "auto" }} data-testid="fit-filter">
          {onlyFit ? "Показать все" : "Только подходящие моей машине"}
        </a>
      </nav>
      {d.status !== "verified" ? (
        <p className="muted">Лента откроется после проверки документов.</p>
      ) : !d.onLine ? (
        <p className="muted">Выйдите на линию (переключатель в меню слева), чтобы видеть рейсы рядом.</p>
      ) : items.length === 0 ? (
        <p className="muted" data-testid="feed-empty">
          В вашем радиусе пока нет рейсов.
        </p>
      ) : (
        <section className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="feed-head" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: "12px", padding: "10px 16px", background: "#f6f3ee", font: "800 11px var(--font-manrope)", letterSpacing: ".06em", color: "#6f6a64" }}>
            <span>ТИП</span>
            <span>ЧТО ВЕЗЁМ</span>
            <span>МАРШРУТ</span>
            <span>КОГДА</span>
            <span style={{ textAlign: "right" }}>ВАМ</span>
          </div>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }} data-testid="feed">
            {items.map((i) => (
              <li key={i.tripId} style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "14px 16px", borderTop: "1px solid #efeae2" }} data-testid="feed-item">
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: "12px", alignItems: "baseline" }}>
                  <span>
                    <span className={i.leg === "delivery" ? "pill navy" : "pill wait"}>{i.leg === "delivery" ? "Доставка" : "Забор"}</span>
                  </span>
                  <span style={{ display: "flex", flexDirection: "column" }}>
                    <strong>{i.bathTitle}</strong>
                    {i.bathWeightKg && <small className="muted">{i.bathWeightKg} кг</small>}
                  </span>
                  <span style={{ display: "flex", flexDirection: "column" }}>
                    <span>
                      {i.from} → {i.to}
                    </span>
                    {i.km !== null && <small className="muted">{i.km} км</small>}
                  </span>
                  <span>
                    {dayMon(new Date(i.at))}, {hm(new Date(i.at))}
                  </span>
                  <strong style={{ textAlign: "right", fontSize: "18px", color: "#15263b" }} data-testid="feed-net">
                    {rub(i.net)}
                  </strong>
                </div>
                {!i.fits && <p style={{ margin: 0, fontSize: "14px", color: "#7b5a12" }}>Нет проверенной машины с фаркопом под эту массу.</p>}
                <FeedActions tripId={i.tripId} fits={i.fits} myOffer={i.myOffer} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="muted" style={{ fontSize: "14px" }}>
        Суммы — уже за вычетом комиссии сервиса 10 %. Предложить свою цену можно — доплату владелец берёт из своей выплаты, клиент не доплачивает.
      </p>
      <section className="card" aria-label="Карта заказов" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <span style={{ font: "800 11px var(--font-manrope)", letterSpacing: ".06em", color: "#6f6a64" }}>
          КАРТА · {all.length} {all.length === 1 ? "ЗАКАЗ" : all.length < 5 && all.length > 1 ? "ЗАКАЗА" : "ЗАКАЗОВ"} В РАДИУСЕ {profile.radiusKm} КМ ОТ {profile.cityName.toUpperCase()}
        </span>
        <div style={{ borderRadius: "12px", overflow: "hidden" }}>
          <OsmMap
            height={320}
            testId="feed-map"
            ariaLabel={`Карта ленты: ${all.length} рейсов в радиусе ${profile.radiusKm} км`}
            circles={[{ id: "radius", lat: profile.baseLat, lng: profile.baseLng, radiusKm: profile.radiusKm }]}
            markers={[
              { id: "me", kind: "base", lat: profile.baseLat, lng: profile.baseLng, caption: "Вы" },
              ...all.flatMap((i) => (i.addrPt ? [{ id: i.tripId, kind: i.leg === "delivery" ? ("delivery" as const) : ("pickup" as const), lat: i.addrPt.lat, lng: i.addrPt.lng, label: rub(i.net), caption: `${i.leg === "delivery" ? "доставка" : "забор"} · ${hm(new Date(i.at))}` }] : [])),
            ]}
            lines={all.flatMap((i) => (i.basePt && i.addrPt ? [{ id: i.tripId, from: i.basePt, to: i.addrPt, label: i.km !== null ? `${i.km} км` : undefined }] : []))}
          />
        </div>
        <span className="muted" style={{ fontSize: "12px" }}>
          ● тёмная — доставка · ● охра — забор · пунктир — ваш радиус. Точный адрес клиента откроется после назначения.
        </span>
      </section>
    </>
  );
}

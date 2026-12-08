import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { BOOST, SERVICES, type ServiceCode } from "@gvidon/shared";
import { requireOwner } from "@/server/owner";
import { dt, rub } from "@/lib/format";
import { BoostButton, ServiceToggle, TariffActions } from "./ServicesClient";

export const metadata: Metadata = { title: "Платные услуги" };

const PLANS = [
  { id: "start", tag: "СТАРТ", name: "Старт", fee: "15 %", price: "бесплатно", feats: [["✓", "Бани в каталоге и на карте"], ["✓", "Все функции кабинета"], ["—", "Стартовая позиция в поиске — после тарифов выше"], ["✕", "Фирменные допы: выкуп и сдача в аренду недоступны"]] },
  { id: "priority", tag: "ПРИОРИТЕТ", name: "Приоритет без бренда", fee: "10 %", price: "5 000 ₽/мес", feats: [["✓", "Всё из «Старта»"], ["✓", "Показы в поиске выше «Старта»"], ["✓", "Комиссия ниже на 5 %"], ["—", "Без фирменного стиля"], ["✕", "Фирменные допы: выкуп и сдача в аренду недоступны"]] },
  { id: "brand", tag: "БРЕНД «ЦАРЬ ГВИДОН»", name: "Бренд", fee: "7 %", price: "без абонплаты", feats: [["✓", "Первые места в поиске"], ["✓", "Самая низкая комиссия"], ["✓", "Логотип на бане по макету, брендированные шапки, халаты, подстилки"], ["✓", "Фирменные допы: выкуп у нас и сдача в аренду — надувные бассейны, купели, шезлонги и др."], ["!", "Нужно пройти брендирование и проверку"]] },
] as const;
const MARK = { "✓": "#3e6a4a", "!": "#9a5b34", "✕": "#8a2c2c", "—": "#6f6a64" } as const;
const SHOWN: ServiceCode[] = ["show_extras", "push", "demand", "breach_pickup"];
const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];

/** Прототип «5.7 Платные услуги»: тарифы, дополнительные услуги, история списаний, подъём в поиске. */
export default async function OwnerServices() {
  const owner = await requireOwner();
  if (!owner) return null;
  const uid = owner.session.userId;
  const now = new Date();
  const [partner, services, baths, charges] = await Promise.all([
    prisma.partnerProfile.findUniqueOrThrow({ where: { userId: uid }, select: { tariff: true, brandRequestedAt: true } }),
    prisma.ownerService.findMany({ where: { ownerId: uid }, select: { code: true, active: true } }),
    prisma.bath.findMany({ where: { ownerId: uid, status: "published" }, select: { id: true, title: true } }),
    prisma.ledgerEntry.findMany({ where: { recipientId: uid, kind: "subscription" }, orderBy: { createdAt: "desc" }, take: 24, select: { id: true, amount: true, createdAt: true, idempotencyKey: true } }),
  ]);
  const boosts = await prisma.bathBoost.findMany({ where: { bathId: { in: baths.map((b) => b.id) }, endsAt: { gt: now } }, select: { bathId: true, endsAt: true } });
  const boostUntil = new Map<string, Date>();
  for (const b of boosts) if (!boostUntil.has(b.bathId) || (boostUntil.get(b.bathId) as Date) < b.endsAt) boostUntil.set(b.bathId, b.endsAt);
  const active = new Set(services.filter((s) => s.active).map((s) => s.code));
  const chargeName = (key: string) => {
    if (key.startsWith("tariff:priority")) return "Тариф «Приоритет»";
    if (key.startsWith("boost:")) return BOOST.title;
    const code = key.split(":")[1] as ServiceCode;
    return SERVICES[code]?.title ?? "Услуга";
  };

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Платные услуги</h1>
        <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Списываются из выплат раз в месяц</span>
      </div>
      <section className="card" aria-label="Тариф">
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "12px" }}>
          <h2>Тариф</h2>
          <span style={{ fontSize: "14px", color: "#5a4a3c" }}>Чем ниже комиссия и выше тариф — тем выше ваши бани в поиске</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", gap: "14px" }} data-testid="tariffs">
          {PLANS.map((p) => {
            const cur = partner.tariff === p.id;
            return (
              <div key={p.id} style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "18px", borderRadius: "12px", background: cur ? "#fbf3e0" : "#ffffff", border: `2px solid ${cur ? "#c9962f" : "#e6e0d6"}` }} data-testid={`tariff-${p.id}`}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                  <span className="tag" style={{ color: cur ? "#7b3f22" : "#5a4a3c" }}>
                    {p.tag}
                  </span>
                  {cur && <span className="pill navy">✓ ВАШ ТАРИФ</span>}
                </div>
                <strong style={{ fontSize: "20px" }}>{p.name}</strong>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "10px" }}>
                  <span style={{ fontSize: "32px", fontWeight: 800 }}>{p.fee}</span>
                  <span style={{ fontSize: "14px", color: "#5a4a3c", lineHeight: "15px" }}>
                    комиссия
                    <br />с заказа
                  </span>
                  <strong style={{ marginLeft: "auto", fontSize: "16px" }}>{p.price}</strong>
                </div>
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "6px", fontSize: "14px", flex: 1 }}>
                  {p.feats.map(([m, t]) => (
                    <li key={t} style={{ display: "flex", gap: "8px" }}>
                      <span style={{ color: MARK[m], fontWeight: 800 }}>{m}</span>
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
                <TariffActions code={p.id} current={partner.tariff} brandRequested={partner.brandRequestedAt !== null} />
              </div>
            );
          })}
        </div>
      </section>

      <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 800 }}>Дополнительные услуги</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: "14px" }} data-testid="services">
        {SHOWN.map((code) => {
          const s = SERVICES[code];
          const on = active.has(code);
          return (
            <div key={code} style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "18px", borderRadius: "12px", background: on ? "#fbf3e0" : "#f6f3ee", border: `1.5px solid ${on ? "#c9962f" : "#f6f3ee"}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                <strong style={{ fontSize: "16px" }}>{s.title}</strong>
                {on && <span className="pill ok">подключено</span>}
              </div>
              <span style={{ fontSize: "14px", lineHeight: "19px", flex: 1 }}>{s.hint}</span>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                <strong style={{ fontSize: "18px" }}>{rub(s.price)}/мес</strong>
                <ServiceToggle code={code} active={on} title={s.title} />
              </div>
            </div>
          );
        })}
      </div>

      <section className="card" style={{ padding: "8px 16px" }} aria-label="История списаний">
        <table className="t" data-testid="charges">
          <thead>
            <tr>
              <th>Месяц</th>
              <th>Услуга</th>
              <th style={{ textAlign: "right" }}>Списано</th>
            </tr>
          </thead>
          <tbody>
            {charges.length === 0 && (
              <tr>
                <td colSpan={3} className="muted">
                  Списаний пока не было.
                </td>
              </tr>
            )}
            {charges.map((c) => (
              <tr key={c.id.toString()}>
                <td>{MONTHS[new Date(c.createdAt.getTime() + 3 * 3_600_000).getUTCMonth()]}</td>
                <td>{chargeName(c.idempotencyKey)}</td>
                <td className="n">{rub(Number(c.amount))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card" aria-label={BOOST.title}>
        <h2>
          {BOOST.title} — {rub(BOOST.price)}
        </h2>
        {baths.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: "14px" }}>
            Доступно для опубликованных бань.
          </p>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "8px" }} data-testid="boosts">
            {baths.map((b) => (
              <li key={b.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px", padding: "10px 14px", borderRadius: "12px", background: "#ffffff", fontSize: "14px" }}>
                <strong style={{ flex: 1 }}>{b.title}</strong>
                {boostUntil.has(b.id) && <span style={{ color: "#2f5a3a", fontWeight: 700 }}>поднята до {dt(boostUntil.get(b.id) as Date)}</span>}
                <BoostButton bathId={b.id} title={b.title} extend={boostUntil.has(b.id)} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

import type { Metadata } from "next";
import { prisma } from "@gvidon/db";
import { requireOwner } from "@/server/owner";
import { ownDrivers } from "@/server/logistics";
import { mskMidnight } from "@/server/ownerSummary";
import { dayMon, hm } from "@/lib/format";
import { DriversBlock, TariffBlock, type TariffState } from "./DeliveryClient";
import { orderPoint } from "@/server/drivers";
import { basePoint } from "@/server/owner";
import { OsmMap } from "@/components/map/OsmMap";

export const metadata: Metadata = { title: "Доставки и маршруты" };

const DAY = 86_400_000;
const RANGES = [
  { id: "today", label: "Сегодня", days: 1, from: 0 },
  { id: "tomorrow", label: "Завтра", days: 1, from: 1 },
  { id: "week", label: "Неделя", days: 7, from: 0 },
] as const;

/** Прототип «5.4 Доставки и маршруты»: выезды на день, свои и наёмные водители, тариф, стоянка и зона. */
export default async function DeliveryPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const owner = await requireOwner();
  if (!owner) return null;
  const sp = await searchParams;
  const ownerId = owner.session.userId;
  const range = RANGES.find((r) => r.id === sp.d) ?? RANGES[0];
  const day0 = mskMidnight(new Date());
  const from = new Date(day0.getTime() + range.from * DAY);
  const to = new Date(from.getTime() + range.days * DAY);
  const [partner, baths, drivers, orders, packing] = await Promise.all([
    prisma.partnerProfile.findUnique({ where: { userId: ownerId }, select: { tubDiscountPct: true, returnTo: true, returnAddress: true } }),
    prisma.bath.findMany({ where: { ownerId }, orderBy: { createdAt: "asc" }, select: { id: true, baseAddress: true, zoneRadiusKm: true, deliveryTariff: true } }),
    ownDrivers(ownerId),
    prisma.order.findMany({
      where: { bath: { ownerId }, selfPickup: false, status: { in: ["confirmed", "in_transit", "at_client", "pickup", "returned"] } },
      orderBy: { deliveryAt: "asc" },
      take: 100,
      select: { id: true, number: true, status: true, deliveryAt: true, pickupAt: true, addressText: true, bath: { select: { id: true, title: true } }, lines: { where: { kind: { in: ["delivery", "pickup"] } }, select: { kind: true, title: true } }, trips: { select: { leg: true, status: true, driverId: true } } },
    }),
    prisma.orderPacking.findMany({ where: { order: { bath: { ownerId } } }, select: { orderId: true, deliveryBy: true, pickupBy: true } }),
  ]);
  const tripDrivers = await prisma.user.findMany({ where: { id: { in: [...new Set(orders.flatMap((o) => o.trips.map((t) => t.driverId)).filter((x): x is string => !!x))] } }, select: { id: true, name: true } });
  const who = (o: (typeof orders)[number], leg: "delivery" | "pickup") => {
    const trip = o.trips.find((t) => t.leg === leg && t.status !== "cancelled");
    if (trip) return trip.driverId ? `везёт водитель-партнёр ${tripDrivers.find((u) => u.id === trip.driverId)?.name ?? ""}`.trim() : "ищем водителя портала";
    const p = packing.find((x) => x.orderId === o.id);
    const by = leg === "delivery" ? p?.deliveryBy : p?.pickupBy;
    const d = by && by !== "self" && by !== "portal" ? drivers.find((x) => x.id === by) : null;
    return d ? `везёт ваш водитель ${d.name}` : by === "self" || !by ? "везёте сами" : "водитель не назначен";
  };
  type Ev = { at: Date; leg: "delivery" | "pickup"; o: (typeof orders)[number] };
  const events: Ev[] = [];
  for (const o of orders) {
    if (o.status === "confirmed" && o.deliveryAt >= from && o.deliveryAt < to) events.push({ at: o.deliveryAt, leg: "delivery", o });
    if (o.pickupAt >= from && o.pickupAt < to) events.push({ at: o.pickupAt, leg: "pickup", o });
  }
  events.sort((a, b) => a.at.getTime() - b.at.getTime());
  // Точки для карты маршрутов: стоянки бань и адреса клиентов в выбранном периоде
  const pts = new Map<string, { lat: number; lng: number } | null>();
  for (const e of events) {
    if (!pts.has(`o:${e.o.id}`)) pts.set(`o:${e.o.id}`, await orderPoint(e.o.id));
    if (!pts.has(`b:${e.o.bath.id}`)) pts.set(`b:${e.o.bath.id}`, await basePoint(e.o.bath.id));
  }
  const mapEvents = events.flatMap((e) => {
    const a = pts.get(`o:${e.o.id}`);
    const b = pts.get(`b:${e.o.bath.id}`);
    return a && b ? [{ e, a, b }] : [];
  });
  const km = (o: (typeof orders)[number], k: string) => o.lines.find((l) => l.kind === k)?.title.match(/(\d+(?:[.,]\d+)?) км/)?.[1];

  // Сегодня у своих водителей
  const todayEnd = new Date(day0.getTime() + DAY);
  const driverToday = (id: string) => {
    const jobs = orders.flatMap((o) => {
      const p = packing.find((x) => x.orderId === o.id);
      const out: string[] = [];
      if (p?.deliveryBy === id && o.deliveryAt >= day0 && o.deliveryAt < todayEnd) out.push(`доставка «${o.bath.title}», ${hm(o.deliveryAt)}`);
      if (p?.pickupBy === id && o.pickupAt >= day0 && o.pickupAt < todayEnd) out.push(`забор «${o.bath.title}», ${hm(o.pickupAt)}`);
      return out;
    });
    return jobs.length ? `Сегодня: ${jobs.join("; ")}` : "Свободен";
  };
  const hired = orders.flatMap((o) =>
    o.trips
      .filter((t) => t.status !== "cancelled")
      .map((t) => ({
        id: o.id,
        number: o.number,
        bath: o.bath.title,
        task: `${t.leg === "delivery" ? "Доставка" : "Забор"} · ${dayMon(t.leg === "delivery" ? o.deliveryAt : o.pickupAt)}, ${hm(t.leg === "delivery" ? o.deliveryAt : o.pickupAt)}`,
        status: t.driverId ? `Назначен: ${tripDrivers.find((u) => u.id === t.driverId)?.name ?? "водитель"}` : "Ищем водителя…",
        ok: !!t.driverId,
      })),
  );

  const first = baths[0];
  const tariff = (first?.deliveryTariff ?? {}) as { pricePerKm?: number; freeKm?: number };
  const initial: TariffState = {
    pricePerKm: Math.round((tariff.pricePerKm ?? 10_000) / 100),
    freeKm: tariff.freeKm ?? 10,
    tubDiscount: ([0, 25, 50, 100].includes(partner?.tubDiscountPct ?? 0) ? (partner?.tubDiscountPct ?? 0) : 0) as TariffState["tubDiscount"],
    radiusKm: first?.zoneRadiusKm ?? 30,
    returnTo: partner?.returnTo === "home" ? "home" : "base",
    returnAddress: partner?.returnAddress ?? "",
    baseAddress: first?.baseAddress ?? "",
    hasBase: Boolean(first?.baseAddress),
  };

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <h1 className="ch">Доставки и маршруты</h1>
        <nav style={{ display: "flex", gap: "6px" }} aria-label="Период">
          {RANGES.map((r) => (
            <a key={r.id} href={r.id === "today" ? "/owner/delivery" : `/owner/delivery?d=${r.id}`} className={r.id === range.id ? "pill navy" : "pill"} style={{ textDecoration: "none", color: r.id === range.id ? "#f3e9d8" : "#15263b" }}>
              {r.label}
            </a>
          ))}
        </nav>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(420px, 100%), 1fr))", gap: "16px" }}>
        <section className="card" aria-label="Выезды" data-testid="trips-day">
          <h2>{range.id === "week" ? "Неделя" : `${range.label}, ${dayMon(from)}`}</h2>
          {events.length === 0 && (
            <p className="muted" style={{ margin: 0, fontSize: "14px" }}>
              Выездов нет.
            </p>
          )}
          {events.map((e, i) => {
            const status = who(e.o, e.leg);
            const notAssigned = status === "ищем водителя портала" || status === "водитель не назначен";
            return (
              <div key={`${e.o.id}-${e.leg}`} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 16px", padding: "12px 0", borderTop: i ? "1px solid #e6e0d6" : 0 }}>
                <strong style={{ minWidth: "52px" }}>{range.id === "week" ? `${dayMon(e.at)} ${hm(e.at)}` : hm(e.at)}</strong>
                <span style={{ flex: "1 1 260px", fontSize: "14px", display: "flex", flexDirection: "column" }}>
                  <span>
                    <b>{e.leg === "delivery" ? "Доставка" : "Забор"}</b> · {e.o.bath.title} · {e.o.addressText.split(",")[0]}
                    {km(e.o, e.leg) ? `, ${km(e.o, e.leg)} км` : ""}
                  </span>
                  <span className="muted">{e.leg === "pickup" && e.o.status === "returned" ? "клиент сдал, акт с фото" : status}</span>
                </span>
                {e.leg === "pickup" && e.o.status === "returned" ? (
                  <a className="pbtn line" href={`/owner/orders/${e.o.id}`}>
                    Принять баню
                  </a>
                ) : notAssigned ? (
                  <a className="pbtn" href={`/owner/orders?open=${e.o.id}`}>
                    Назначить
                  </a>
                ) : (
                  <a className="pbtn line" href={`/owner/orders/${e.o.id}`}>
                    Трекинг
                  </a>
                )}
              </div>
            );
          })}
        </section>
        <div style={{ minHeight: "280px", borderRadius: "12px", overflow: "hidden", position: "relative" }}>
          <OsmMap
            height="fill"
            testId="owner-route-map"
            ariaLabel={`Карта маршрутов: ${mapEvents.length} рейсов`}
            markers={[
              ...[...new Map(mapEvents.map((m) => [m.e.o.bath.id, m])).values()].map((m) => ({ id: `b${m.e.o.bath.id}`, kind: "base" as const, lat: m.b.lat, lng: m.b.lng, caption: m.e.o.bath.title })),
              ...mapEvents.map((m) => ({ id: `${m.e.leg}${m.e.o.id}`, kind: m.e.leg === "delivery" ? ("delivery" as const) : ("pickup" as const), lat: m.a.lat, lng: m.a.lng, caption: `${hm(m.e.at)} · №${m.e.o.number}` })),
            ]}
            lines={mapEvents.map((m) => ({ id: `${m.e.leg}${m.e.o.id}`, from: m.b, to: m.a }))}
          />
        </div>
      </div>
      <DriversBlock drivers={drivers.map((d) => ({ id: d.id, name: d.name, phone: d.phoneMasked, onDuty: d.onDuty, today: driverToday(d.id) }))} hired={hired} />
      <TariffBlock initial={initial} baths={baths.length} basePt={baths[0] ? await basePoint(baths[0].id) : null} />
    </>
  );
}

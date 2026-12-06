import type { Metadata } from "next";
import Link from "next/link";
import { myTrips, requireDriver } from "@/server/drivers";

export const metadata: Metadata = { title: "Календарь рейсов" };

const day = (iso: string) => new Date(iso).toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow", weekday: "long", day: "numeric", month: "long" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("ru-RU", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit" });

/** Календарь водителя: рейсы по дням. */
export default async function DriverCalendar() {
  const d = await requireDriver();
  if (!d) return null;
  const trips = (await myTrips(d.session.userId)).filter((t) => t.status === "assigned");
  const byDay = new Map<string, typeof trips>();
  for (const t of trips) byDay.set(day(t.at), [...(byDay.get(day(t.at)) ?? []), t]);
  return (
    <>
      <h1 className="font-display mb-6 text-3xl text-navy">Календарь рейсов</h1>
      {byDay.size === 0 ? (
        <p className="text-ink/70">Рейсов пока нет.</p>
      ) : (
        <div className="flex flex-col gap-6" data-testid="driver-calendar">
          {[...byDay].map(([d, list]) => (
            <section key={d}>
              <h2 className="mb-2 font-semibold capitalize text-navy">{d}</h2>
              <ul className="flex flex-col gap-2">
                {list.map((t) => (
                  <li key={t.tripId}>
                    <Link href={`/driver/trips/${t.orderId}`} className="flex flex-wrap gap-3 rounded-lg border border-navy/10 bg-white px-3 py-2 text-sm">
                      <span className="font-mono">{time(t.at)}</span>
                      <span>{t.leg === "delivery" ? "Доставка" : "Забор"}</span>
                      <span>{t.bathTitle}</span>
                      <span className="text-ink/70">{t.address}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { myTrips, requireDriver } from "@/server/drivers";
import { dt, rub } from "@/lib/format";
import { Countdown } from "@/components/orders/Countdown";

export const metadata: Metadata = { title: "Мои рейсы" };

/** Мои рейсы: ближайший первым, таймер до выезда, телефон клиента — за 3 ч до доставки. */
export default async function DriverTrips() {
  const d = await requireDriver();
  if (!d) return null;
  const trips = await myTrips(d.session.userId);
  const active = trips.filter((t) => t.status === "assigned");
  const done = trips.filter((t) => t.status === "done");
  const soon = Date.now() + 24 * 3_600_000;
  return (
    <>
      <h1 className="font-display mb-6 text-3xl text-navy">Мои рейсы</h1>
      {active.length === 0 ? (
        <p className="mb-8 text-ink/70">
          Активных рейсов нет. Загляните в{" "}
          <Link href="/driver" className="underline">
            ленту
          </Link>
          .
        </p>
      ) : (
        <ul className="mb-10 flex flex-col gap-3" data-testid="my-trips">
          {active.map((t) => (
            <li key={t.tripId} className="rounded-2xl border border-navy/10 bg-white p-4" data-testid="my-trip">
              <Link href={`/driver/trips/${t.orderId}`} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="rounded-full bg-paper px-2 py-0.5 text-xs">{t.leg === "delivery" ? "Доставка" : "Забор"}</span>
                  <span className="font-semibold text-navy">
                    №{t.number} · {t.bathTitle}
                  </span>
                  <span className="text-sm">{dt(t.at)}</span>
                  {new Date(t.at).getTime() < soon && new Date(t.at).getTime() > Date.now() && <Countdown until={t.at} label="до рейса" />}
                  <span className="ml-auto font-semibold">{rub(t.net)}</span>
                </div>
                <p className="text-sm">{t.leg === "delivery" ? `${t.returnTo} → ${t.address}` : `${t.address} → ${t.returnTo}`}</p>
                <p className="text-sm text-ink/70">
                  Клиент: {t.client.name}, {t.client.phone}
                  {!t.client.revealed && " (номер откроется за 3 часа до доставки)"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <>
          <h2 className="mb-3 text-lg font-semibold text-navy">Завершённые</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {done.map((t) => (
              <li key={t.tripId} className="flex flex-wrap gap-3 rounded-lg border border-navy/10 px-3 py-2">
                <span>
                  №{t.number} · {t.leg === "delivery" ? "доставка" : "забор"}
                </span>
                <span>{dt(t.at)}</span>
                <span className="ml-auto font-medium">{rub(t.net)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

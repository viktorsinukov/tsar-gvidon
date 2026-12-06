import type { Metadata } from "next";
import Link from "next/link";
import { feed, requireDriver } from "@/server/drivers";
import { dt, rub } from "@/lib/format";
import { FeedActions, OnLineToggle } from "@/components/drivers/FeedActions";

export const metadata: Metadata = { title: "Лента рейсов" };

/** Лента (ТЗ 7): рейсы в радиусе, сумма за вычетом 10 %, фильтр «подходят моей машине», «Взять» и «Предложить цену». */
export default async function DriverFeed({ searchParams }: { searchParams: Promise<{ fit?: string }> }) {
  const d = await requireDriver();
  if (!d) return null;
  const onlyFit = (await searchParams).fit === "1";
  const items = (await feed(d.session.userId)).filter((i) => !onlyFit || i.fits);
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="font-display text-3xl text-navy">Лента рейсов</h1>
        <OnLineToggle onLine={d.onLine} verified={d.status === "verified"} />
        <Link href={onlyFit ? "/driver" : "/driver?fit=1"} className="ml-auto text-sm text-navy underline" data-testid="fit-filter">
          {onlyFit ? "Показать все" : "Только подходящие моей машине"}
        </Link>
      </div>
      {d.status !== "verified" ? (
        <p className="text-ink/70">Лента откроется после проверки документов.</p>
      ) : !d.onLine ? (
        <p className="text-ink/70">Выйдите на линию, чтобы видеть рейсы рядом.</p>
      ) : items.length === 0 ? (
        <p className="text-ink/70" data-testid="feed-empty">
          В вашем радиусе пока нет рейсов.
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="feed">
          {items.map((i) => (
            <li key={i.tripId} className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4" data-testid="feed-item">
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-full bg-paper px-2 py-0.5 text-xs">{i.leg === "delivery" ? "Доставка" : "Забор"}</span>
                <span className="font-semibold text-navy">{i.bathTitle}</span>
                <span className="text-sm text-ink/70">{dt(i.at)}</span>
                <span className="ml-auto text-lg font-semibold text-navy" data-testid="feed-net">
                  {rub(i.net)}
                </span>
              </div>
              <p className="text-sm">
                {i.from} → {i.to}
                {i.km !== null && ` · ~${i.km} км`}
                {i.bathWeightKg && ` · ${i.bathWeightKg} кг`}
              </p>
              {!i.fits && <p className="text-xs text-amber-800">Нет проверенной машины с фаркопом под эту массу.</p>}
              <FeedActions tripId={i.tripId} fits={i.fits} myOffer={i.myOffer} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { BATH_TYPES } from "@gvidon/shared";
import { SearchForm } from "@/components/search/SearchForm";
import { searchBaths } from "@/server/catalog";
import { mskToDate, parseQuery, toParams } from "@/lib/search";
import { ratingOf } from "@/server/reviews";
import { km, rub } from "@/lib/format";
import { track, trackDemand } from "@/server/metrics";

export const metadata: Metadata = { title: "Поиск бани" };
export const dynamic = "force-dynamic";

const ERR = {
  lead_time: "Ближайшая доставка — не раньше чем через 3 часа.",
  invalid_period: "Забор должен быть позже доставки.",
  need_point: "Выберите адрес из подсказок или включите самовывоз.",
} as const;

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = parseQuery(await searchParams);
  const deliveryAt = mskToDate(q.from);
  const pickupAt = mskToDate(q.to);
  const point = q.lat !== null && q.lng !== null ? { lat: q.lat, lng: q.lng } : null;
  const ready = deliveryAt && pickupAt && (point || q.self);
  const results = ready
    ? await searchBaths({ point, deliveryAt, pickupAt, selfPickup: q.self, type: q.type, minCapacity: q.cap, maxTotal: q.max ? q.max * 100 : undefined, hourlyOnly: q.hourly, sort: q.sort })
    : null;
  if (Array.isArray(results)) {
    await track("search");
    if (deliveryAt) await trackDemand(point, deliveryAt, results.length);
  }
  const ratings = Array.isArray(results) ? await ratingOf(results.map((r) => r.id)) : new Map<string, { avg: number; count: number }>();

  return (
    <main>
      <header className="bg-navy">
        <div className="mx-auto max-w-6xl px-6 py-4">
          <Link href="/" className="font-display mb-3 inline-block text-lg text-paper">
            Царь Гвидон
          </Link>
          <SearchForm initial={q} compact />
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-6 py-8 md:grid-cols-[240px_1fr]">
        <form method="get" className="flex flex-col gap-3 text-sm" aria-label="Фильтры">
          {(["addr", "lat", "lng", "from", "to"] as const).map((k) => (q[k] !== null && q[k] !== "" ? <input key={k} type="hidden" name={k} value={String(q[k])} /> : null))}
          {q.self && <input type="hidden" name="self" value="1" />}
          <label className="flex flex-col gap-1">
            <span className="font-medium">Тип</span>
            <select name="type" defaultValue={q.type ?? ""} className="btn rounded-xl border border-navy/20 bg-white px-3">
              <option value="">Любой</option>
              {Object.entries(BATH_TYPES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Гостей от</span>
            <input name="cap" type="number" min={1} max={100} defaultValue={q.cap ?? ""} className="btn rounded-xl border border-navy/20 bg-white px-3" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Итого до, ₽</span>
            <input name="max" type="number" min={1} defaultValue={q.max ?? ""} className="btn rounded-xl border border-navy/20 bg-white px-3" />
          </label>
          <label className="flex items-center gap-2">
            <input name="hourly" type="checkbox" value="1" defaultChecked={q.hourly} className="size-4" /> Почасовая аренда
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Сортировка</span>
            <select name="sort" defaultValue={q.sort} className="btn rounded-xl border border-navy/20 bg-white px-3">
              <option value="price">Сначала дешевле</option>
              <option value="distance">Ближе ко мне</option>
              <option value="popular">Популярные</option>
            </select>
          </label>
          <button type="submit" className="btn rounded-full bg-navy px-5 font-medium text-paper">
            Применить
          </button>
        </form>

        <section aria-live="polite">
          {!ready && <p className="text-ink/70">Укажите адрес и время, чтобы увидеть свободные бани с итоговой ценой.</p>}
          {typeof results === "string" && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
              {ERR[results]}
            </p>
          )}
          {Array.isArray(results) && results.length === 0 && (
            <div className="rounded-2xl bg-paper p-6">
              <p className="font-semibold text-navy">На эти даты по этому адресу свободных бань нет.</p>
              <p className="text-ink/70">Попробуйте другие даты или включите самовывоз.</p>
            </div>
          )}
          {Array.isArray(results) && results.length > 0 && (
            <>
              <p className="mb-4 text-sm text-ink/60" data-testid="results-count">
                Найдено: {results.length}
              </p>
              <ul className="flex flex-col gap-4" data-testid="results">
                {results.map((r) => (
                  <li key={r.id} className="overflow-hidden rounded-2xl border border-navy/10 bg-white sm:flex">
                    {r.photoId && (
                      // eslint-disable-next-line @next/next/no-img-element -- фото отдаёт API с проверкой статуса бани
                      <img src={`/api/media/${r.photoId}?w=640`} alt={r.title} loading="lazy" decoding="async" className="h-48 w-full object-cover sm:h-auto sm:w-64" />
                    )}
                    <div className="flex flex-1 flex-col gap-2 p-4">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <Link href={`/baths/${r.id}?${toParams(q)}`} className="text-xl font-semibold text-navy hover:underline">
                          {r.title}
                        </Link>
                        <span className="text-sm text-ink/60">
                          {BATH_TYPES[r.type as keyof typeof BATH_TYPES]} · до {r.capacity} чел. · {r.year} г.
                          {ratings.get(r.id) && ` · ★ ${ratings.get(r.id)?.avg.toFixed(1)} (${ratings.get(r.id)?.count})`}
                        </span>
                      </div>
                      <p className="text-sm text-ink/70">
                        {r.quote.rental.mode === "hourly" ? `${r.quote.rental.units} ч` : `${r.quote.rental.units} сут.`} — {rub(r.quote.rental.total)}
                        {q.self ? " · самовывоз" : ` · доставка и забор ${rub(r.quote.deliveryTotal)}`}
                        {r.distanceKm !== null && !q.self && ` · ${km(r.distanceKm)} от стоянки`}
                      </p>
                      <div className="mt-auto flex flex-wrap items-end justify-between gap-3">
                        <div>
                          <p className="text-2xl font-semibold text-navy" data-testid="result-total">
                            {rub(r.quote.orderTotal)}
                          </p>
                          <p className="text-xs text-ink/60">+ залог {rub(r.quote.deposit)} (вернётся после сдачи)</p>
                        </div>
                        <Link href={`/baths/${r.id}?${toParams(q)}`} className="btn inline-flex items-center rounded-full bg-gold px-5 font-semibold text-navy">
                          Подробнее
                        </Link>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

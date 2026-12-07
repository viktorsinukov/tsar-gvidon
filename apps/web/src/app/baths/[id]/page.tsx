import type { Metadata } from "next";
import { track } from "@/server/metrics";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BATH_TYPES, CHECKLIST, KIT_ITEMS, QUOTE_FAILURE_TEXT, formatHHMM, quoteBath, type ChecklistGroup } from "@gvidon/shared";
import { SearchForm } from "@/components/search/SearchForm";
import { inDeliveryZone, publicBath, straightKmFor } from "@/server/catalog";
import { mskToDate, parseQuery, toParams } from "@/lib/search";
import { dt, rub } from "@/lib/format";
import { publicReviews, ratingOf } from "@/server/reviews";
import { BookPanel } from "./BookPanel";

export const dynamic = "force-dynamic";
const WD = ["", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const b = await publicBath((await params).id);
  return { title: b ? b.title : "Баня не найдена" };
}

export default async function BathPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const bath = await publicBath((await params).id);
  if (!bath) notFound();
  await track("bath_view");
  const q = parseQuery(await searchParams);
  const deliveryAt = mskToDate(q.from);
  const pickupAt = mskToDate(q.to);
  const point = q.lat !== null && q.lng !== null ? { lat: q.lat, lng: q.lng } : null;

  let offer: { ok: true; total: number; rental: number; delivery: number; label: string } | { ok: false; reason: string } | null = null;
  if (deliveryAt && pickupAt && (point || q.self)) {
    const busy = bath.busy.some((b) => new Date(b.from) < pickupAt && new Date(b.to) > deliveryAt);
    const zoneOk = q.self || (point ? await inDeliveryZone(bath.id, point) : false);
    const quote = quoteBath(bath.pricing, { deliveryAt, pickupAt, selfPickup: q.self, straightKm: q.self ? null : straightKmFor(bath, point) });
    if (busy) offer = { ok: false, reason: "Баня занята на эти даты" };
    else if (!zoneOk) offer = { ok: false, reason: "Адрес вне зоны доставки этой бани" };
    else if (!quote.ok) offer = { ok: false, reason: QUOTE_FAILURE_TEXT[quote.reason] };
    else
      offer = {
        ok: true,
        total: quote.orderTotal,
        rental: quote.rental.total,
        delivery: quote.deliveryTotal,
        label: quote.rental.mode === "hourly" ? `${quote.rental.units} ч` : `${quote.rental.units} сут.`,
      };
  }

  const [reviews, ratings] = await Promise.all([publicReviews(bath.id), ratingOf([bath.id])]);
  const rating = ratings.get(bath.id);
  const groups = (Object.entries(bath.checklist) as [ChecklistGroup, string[]][]).filter(([, items]) => items.length > 0);

  return (
    <main className="pb-28">
      <header className="bg-navy">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-6 py-4">
          <Link href="/" className="font-display text-lg text-paper">
            Царь Гвидон
          </Link>
          <Link href={`/search?${toParams(q)}`} className="text-sm text-paper/80 hover:text-gold-soft">
            ← к результатам
          </Link>
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-6 py-8">
        <div className="flex snap-x gap-3 overflow-x-auto" data-testid="bath-photos">
          {bath.photos.map((id, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- фото отдаёт API с проверкой статуса бани
            <img key={id} src={`/api/media/${id}?w=1280`} alt={`${bath.title}, фото ${i + 1}`} loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"} decoding="async" className="h-72 w-[28rem] max-w-[85vw] shrink-0 snap-start rounded-2xl object-cover" />
          ))}
        </div>

        <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
          <div className="flex flex-col gap-8">
            <div>
              <h1 className="font-display text-4xl text-navy">{bath.title}</h1>
              {rating && (
                <p className="mt-1 text-sm" data-testid="bath-rating">
                  <span className="text-gold">★</span> {rating.avg.toFixed(1)} · {rating.count} {rating.count === 1 ? "отзыв" : rating.count < 5 ? "отзыва" : "отзывов"}
                </p>
              )}
              <p className="mt-2 text-ink/70">
                {BATH_TYPES[bath.type as keyof typeof BATH_TYPES]} · до {bath.capacity} чел. · {bath.year} г. выпуска
                {bath.material && ` · ${bath.material}`}
                {bath.sizeText && ` · ${bath.sizeText}`}
                {bath.steamCount > 0 && ` · ${bath.steamCount} парений через сервис`}
              </p>
              {bath.description && <p className="mt-4 whitespace-pre-line">{bath.description}</p>}
            </div>

            {groups.length > 0 && (
              <section>
                <h2 className="mb-3 text-xl font-semibold text-navy">Что внутри</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  {groups.map(([g, items]) => (
                    <div key={g}>
                      <p className="text-sm font-medium text-ink/60">{CHECKLIST[g].title}</p>
                      <p>{items.map((i) => (CHECKLIST[g].items as Record<string, string>)[i]).join(", ")}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {bath.kit.length > 0 && (
              <section>
                <h2 className="mb-3 text-xl font-semibold text-navy">Входит в комплект</h2>
                <ul className="flex flex-wrap gap-2">
                  {bath.kit.map((k) => (
                    <li key={k.item} className="rounded-full bg-paper px-3 py-1 text-sm">
                      {KIT_ITEMS[k.item]} × {k.qty}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section>
              <h2 className="mb-3 text-xl font-semibold text-navy">Правила</h2>
              <ul className="flex flex-col gap-1 text-sm">
                {bath.pricing.windows.length > 0 && (
                  <li>
                    Доставка и забор: {bath.pricing.windows.map((w) => `${WD[w.weekday]} ${formatHHMM(w.from)}–${formatHHMM(w.to)}`).join(", ")}
                    {bath.pricing.tariff.nightSurcharge > 0 && `; вне окон +${rub(bath.pricing.tariff.nightSurcharge)}`}
                  </li>
                )}
                <li>
                  Залог {rub(bath.pricing.deposit)} — блокируется и возвращается после сдачи. Уборка, если баню вернули неубранной, — {rub(bath.cleaningFee)}.
                </li>
                <li>Отмена: больше чем за 12 ч — бесплатно; от 3 до 12 ч — удерживается 15 %; меньше 3 ч — 30 %.</li>
                {bath.rules && <li className="whitespace-pre-line">{bath.rules}</li>}
              </ul>
            </section>

            {bath.busy.length > 0 && (
              <section>
                <h2 className="mb-3 text-xl font-semibold text-navy">Занято</h2>
                <ul className="flex flex-wrap gap-2 text-sm" data-testid="busy-list">
                  {bath.busy.slice(0, 12).map((b) => (
                    <li key={b.from} className="rounded-lg bg-paper px-3 py-1">
                      {dt(b.from)} — {dt(b.to)}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {reviews.length > 0 && (
              <section>
                <h2 className="mb-3 text-xl font-semibold text-navy">Отзывы</h2>
                <ul className="flex flex-col gap-3" data-testid="reviews">
                  {reviews.map((r) => (
                    <li key={r.id} className="rounded-xl bg-white p-4 text-sm">
                      <p className="text-gold">{"★".repeat(r.rating)}<span className="text-ink/20">{"★".repeat(5 - r.rating)}</span></p>
                      {r.text && <p className="mt-1">{r.text}</p>}
                      {r.reply && <p className="mt-2 border-l-2 border-gold pl-3 text-ink/70">Владелец: {r.reply}</p>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section>
              <h2 className="mb-3 text-xl font-semibold text-navy">Зона доставки</h2>
              <p className="text-sm">
                {bath.radiusKm ? `До ${bath.radiusKm} км от стоянки${bath.baseAddress ? ` (${bath.baseAddress.split(",").slice(0, 2).join(",")})` : ""}.` : "Только самовывоз."}
                {bath.pricing.selfPickup && bath.radiusKm ? " Возможен самовывоз." : ""}
              </p>
            </section>
          </div>

          <aside className="lg:sticky lg:top-6 lg:self-start">
            {offer?.ok ? (
              <BookPanel
                bathId={bath.id}
                query={toParams(q)}
                summary={{ total: offer.total, rental: offer.rental, delivery: offer.delivery, label: offer.label, deposit: bath.pricing.deposit, self: q.self, from: q.from, to: q.to, addr: q.addr }}
                extras={bath.extras}
              />
            ) : (
              <div className="flex flex-col gap-4 rounded-2xl border border-navy/10 bg-white p-5">
                <p className="text-2xl font-semibold text-navy">от {rub(bath.pricing.prices.day3plus)} / сут.</p>
                {offer && !offer.ok && (
                  <p role="alert" data-testid="offer-error" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    {offer.reason}
                  </p>
                )}
                <p className="text-sm text-ink/70">Укажите адрес и время — посчитаем итог с доставкой.</p>
                <SearchForm initial={q} compact />
              </div>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}

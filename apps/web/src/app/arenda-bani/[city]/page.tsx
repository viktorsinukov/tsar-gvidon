import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@gvidon/db";
import { BATH_TYPES, CITIES, cityBySlug, citySlug } from "@gvidon/shared";
import { SearchForm } from "@/components/search/SearchForm";
import { defaultPeriod, toParams } from "@/lib/search";
import { rub } from "@/lib/format";
import { ratingOf } from "@/server/reviews";
import { JsonLd } from "@/components/JsonLd";

export const dynamic = "force-dynamic";

/** Предложный падеж для заголовков — для городов справочника; иначе «г. Название». */
const IN: Record<string, string> = {
  Москва: "Москве",
  "Санкт-Петербург": "Санкт-Петербурге",
  Казань: "Казани",
  Краснодар: "Краснодаре",
  Сочи: "Сочи",
  Истра: "Истре",
  Звенигород: "Звенигороде",
  Одинцово: "Одинцово",
  Анапа: "Анапе",
  Геленджик: "Геленджике",
};
const inCity = (name: string) => (IN[name] ? `в ${IN[name]}` : `в г. ${name}`);

export async function generateMetadata({ params }: { params: Promise<{ city: string }> }): Promise<Metadata> {
  const c = cityBySlug((await params).city);
  if (!c) return { title: "Город не найден" };
  return {
    title: `Аренда мобильной бани ${inCity(c.name)} с доставкой`,
    description: `Бани-бочки, квадро, бани на колёсах, чаны и купели с доставкой ${inCity(c.name)} (${c.region}). Итоговая цена с доставкой сразу, подтверждение за 10 минут.`,
    alternates: { canonical: `/arenda-bani/${citySlug(c.name)}` },
  };
}

export default async function CityPage({ params }: { params: Promise<{ city: string }> }) {
  const city = cityBySlug((await params).city);
  if (!city) notFound();
  // Бани, в зону доставки которых попадает центр города
  const ids = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM baths
    WHERE status = 'published' AND delivery_zone IS NOT NULL
      AND ST_Covers(delivery_zone, ST_SetSRID(ST_MakePoint(${city.lng}::float8, ${city.lat}::float8), 4326)::geography)
    LIMIT 60`;
  const baths = await prisma.bath.findMany({
    where: { id: { in: ids.map((r) => r.id) } },
    orderBy: [{ steamCount: "desc" }, { publishedAt: "asc" }],
    select: { id: true, title: true, type: true, capacity: true, priceDay3plus: true, priceDay1: true, media: { where: { kind: "bath_photo", status: "ready" }, take: 1, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true } } },
  });
  const ratings = await ratingOf(baths.map((b) => b.id));
  const period = defaultPeriod();
  const q = { addr: `${city.name}, ${city.region}`, lat: city.lat, lng: city.lng, ...period, self: false, sort: "price" as const };
  const nearby = CITIES.filter((c) => c.region === city.region && c.name !== city.name).slice(0, 12);

  const site = process.env.APP_ORIGIN ?? "";
  const cityLd = [
    {
      "@context": "https://schema.org",
      "@type": "Service",
      name: `Аренда мобильной бани ${inCity(city.name)}`,
      serviceType: "Аренда мобильной бани с доставкой",
      areaServed: { "@type": "City", name: city.name },
      provider: { "@type": "Organization", name: "Царь Гвидон", url: site || undefined },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Главная", item: `${site}/` },
        { "@type": "ListItem", position: 2, name: "Аренда бань по городам", item: `${site}/arenda-bani` },
        { "@type": "ListItem", position: 3, name: city.name, item: `${site}/arenda-bani/${citySlug(city.name)}` },
      ],
    },
  ];
  return (
    <main>
      {cityLd.map((d, i) => (
        <JsonLd key={i} data={d} />
      ))}
      <section className="bg-navy text-paper">
        <div className="mx-auto max-w-[1240px] px-6 py-12">
          <h1 className="font-display mb-3 text-4xl">Аренда мобильной бани {inCity(city.name)}</h1>
          <p className="mb-6 max-w-2xl text-paper/80">
            Привезём баню-бочку, квадро, баню на колёсах, чан или купель к дому, на дачу или на базу отдыха. Цена с доставкой — сразу, владелец подтвердит заявку за 10 минут.
          </p>
          <SearchForm initial={q} />
        </div>
      </section>
      <section className="mx-auto max-w-[1240px] px-6 py-10">
        <h2 className="font-display mb-6 text-2xl text-navy">
          {baths.length > 0 ? `Бани с доставкой ${inCity(city.name)}: ${baths.length}` : `Скоро ${inCity(city.name)}`}
        </h2>
        {baths.length === 0 ? (
          <p className="text-ink/70">Мы подключаем владельцев бань в регионе «{city.region}». Оставьте заявку через поиск — покажем, как только появятся свободные бани.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="city-baths">
            {baths.map((b) => (
              <li key={b.id} className="overflow-hidden rounded-2xl bg-white">
                {b.media[0] && (
                  // eslint-disable-next-line @next/next/no-img-element -- фото отдаёт API с проверкой статуса бани
                  <img src={`/api/media/${b.media[0].id}?w=640`} alt={b.title} loading="lazy" decoding="async" className="h-44 w-full object-cover" />
                )}
                <div className="p-4">
                  <Link href={`/baths/${b.id}?${toParams(q)}`} className="font-semibold text-navy hover:underline">
                    {b.title}
                  </Link>
                  <p className="text-sm text-ink/70">
                    {BATH_TYPES[b.type as keyof typeof BATH_TYPES]} · до {b.capacity} чел.
                    {ratings.get(b.id) && ` · ★ ${ratings.get(b.id)?.avg.toFixed(1)}`}
                  </p>
                  <p className="mt-1 font-medium">от {rub(b.priceDay3plus ?? b.priceDay1 ?? 0)} / сут.</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {nearby.length > 0 && (
        <section className="mx-auto max-w-[1240px] px-6 pb-6">
          <h2 className="mb-3 text-lg font-semibold text-navy">Рядом</h2>
          <ul className="flex flex-wrap gap-2">
            {nearby.map((c) => (
              <li key={c.name}>
                <Link href={`/arenda-bani/${citySlug(c.name)}`} className="inline-block rounded-full bg-white px-3 py-1 text-sm">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

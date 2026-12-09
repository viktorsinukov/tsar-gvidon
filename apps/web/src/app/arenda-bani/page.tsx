import type { Metadata } from "next";
import Link from "next/link";
import { CITIES, citySlug } from "@gvidon/shared";

export const metadata: Metadata = {
  title: "Аренда мобильной бани по городам",
  description: "Бани-бочки, квадро, бани на колёсах, чаны и купели с доставкой: Москва и Подмосковье, Санкт-Петербург, Краснодарский край, Татарстан.",
  alternates: { canonical: "/arenda-bani" },
};

export default function CitiesIndex() {
  const byRegion = CITIES.reduce<Record<string, typeof CITIES[number][]>>((acc, c) => ((acc[c.region] ??= []).push(c), acc), {});
  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <h1 className="font-display mb-8 text-4xl text-navy">Аренда мобильной бани</h1>
      <div className="grid gap-8 md:grid-cols-2">
        {Object.entries(byRegion).map(([region, cities]) => (
          <section key={region}>
            <h2 className="mb-2 text-lg font-semibold text-navy">{region}</h2>
            <ul className="flex flex-wrap gap-2">
              {cities.map((c) => (
                <li key={c.name}>
                  <Link href={`/arenda-bani/${citySlug(c.name)}`} className="inline-block rounded-full bg-white px-3 py-1 text-sm hover:bg-paper">
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}

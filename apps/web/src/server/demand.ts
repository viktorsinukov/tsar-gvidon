import "server-only";
import { prisma } from "@gvidon/db";
import { buildDemand, CITIES, citiesInZone, citySlug, mskDay } from "@gvidon/shared";
import { basePoint } from "./owner";
import { flushMetrics } from "./metrics";

const DAY = 86_400_000;
const MSK = 3 * 3_600_000;

export async function demandActive(ownerId: string): Promise<boolean> {
  return (await prisma.ownerService.count({ where: { ownerId, code: "demand", active: true } })) > 0;
}

/** Города владельца: по стоянкам и радиусам доставки опубликованных бань. */
async function ownerCities(ownerId: string) {
  const baths = await prisma.bath.findMany({ where: { ownerId, status: "published" }, select: { id: true, zoneRadiusKm: true } });
  const cities = new Set<string>();
  for (const b of baths) {
    const p = await basePoint(b.id);
    if (p) for (const c of citiesInZone(p, b.zoneRadiusKm ?? 30)) cities.add(c);
  }
  return { baths: baths.map((b) => b.id), cities: [...cities] };
}

/** Отчёт на 30 дней вперёд по поискам за последние 60 дней. */
export async function demandReport(ownerId: string, now = new Date()) {
  await flushMetrics();
  const { baths, cities } = await ownerCities(ownerId);
  const today = mskDay(now);
  const dates = Array.from({ length: 30 }, (_, i) => mskDay(new Date(now.getTime() + i * DAY)));
  const rows = cities.length
    ? await prisma.demandStat.groupBy({
        by: ["city", "wanted"],
        where: { city: { in: cities }, wanted: { gte: new Date(`${today}T00:00:00Z`), lte: new Date(`${dates.at(-1)}T00:00:00Z`) }, day: { gte: new Date(now.getTime() - 60 * DAY) } },
        _sum: { searches: true, empty: true },
      })
    : [];
  // День занят, если в этот день заняты все опубликованные бани владельца.
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - MSK);
  const blocks = baths.length ? await prisma.calendarBlock.findMany({ where: { bathId: { in: baths }, endsAt: { gt: from }, startsAt: { lt: new Date(from.getTime() + 30 * DAY) } }, select: { bathId: true, startsAt: true, endsAt: true } }) : [];
  const busy = new Set<string>();
  for (const date of dates) {
    const s = Date.parse(`${date}T00:00:00Z`) - MSK;
    const e = s + DAY;
    const taken = new Set(blocks.filter((b) => b.startsAt.getTime() < e && b.endsAt.getTime() > s).map((b) => b.bathId));
    if (baths.length && taken.size >= baths.length) busy.add(date);
  }
  const report = buildDemand(
    rows.map((r) => ({ city: r.city, wanted: r.wanted.toISOString().slice(0, 10), searches: r._sum.searches ?? 0, empty: r._sum.empty ?? 0 })),
    cities,
    dates,
    busy,
  );
  const names = new Map(CITIES.map((c) => [citySlug(c.name), c.name]));
  return { ...report, cities: cities.map((c) => names.get(c) ?? c), cityName: (slug: string) => names.get(slug) ?? slug, hasBaths: baths.length > 0 };
}

/**
 * Анализ спроса (ТЗ 4.1, платная услуга владельца): какие даты и города ищут клиенты
 * и где поиск не нашёл ни одной свободной бани. Только агрегаты за сутки — без cookies и персональных данных.
 */
import { CITIES, citySlug, type City } from "../geo/cities";
import { haversineKm } from "../geo/geo";

/** Ближайший город справочника к точке поиска (не дальше maxKm), для группировки спроса. */
export function nearestCity(point: { lat: number; lng: number }, maxKm = 60): City | null {
  let best: City | null = null;
  let bestKm = Infinity;
  for (const c of CITIES) {
    const km = haversineKm(point, c);
    if (km < bestKm) {
      best = c;
      bestKm = km;
    }
  }
  return bestKm <= maxKm ? best : null;
}

/** Города в зоне доставки бани: ближайший к базе и все в пределах радиуса. */
export function citiesInZone(base: { lat: number; lng: number }, radiusKm: number): string[] {
  const out = new Set<string>();
  const home = nearestCity(base);
  if (home) out.add(citySlug(home.name));
  for (const c of CITIES) if (haversineKm(base, c) <= radiusKm) out.add(citySlug(c.name));
  return [...out];
}

export interface DemandRow {
  wanted: string; // YYYY-MM-DD, на какую дату хотят баню
  city: string; // slug
  searches: number;
  empty: number; // поиски без единой свободной бани
}

export interface DemandDay {
  date: string;
  searches: number;
  empty: number;
  /** У владельца есть свободная баня в этот день. */
  free: boolean;
  /** Спрос выше обычного: поисков в 1,5 раза больше среднего по периоду и не меньше трёх. */
  hot: boolean;
}

/** Спрос по датам в городах владельца + его свободные дни. Подсказка: высокий спрос, а вы свободны. */
export function buildDemand(rows: readonly DemandRow[], cities: readonly string[], dates: readonly string[], busyDates: ReadonlySet<string>): { days: DemandDay[]; byCity: { city: string; searches: number; empty: number }[]; totals: { searches: number; empty: number } } {
  const mine = rows.filter((r) => cities.includes(r.city));
  const perDate = new Map<string, { searches: number; empty: number }>();
  const perCity = new Map<string, { searches: number; empty: number }>();
  for (const r of mine) {
    const d = perDate.get(r.wanted) ?? { searches: 0, empty: 0 };
    d.searches += r.searches;
    d.empty += r.empty;
    perDate.set(r.wanted, d);
    const c = perCity.get(r.city) ?? { searches: 0, empty: 0 };
    c.searches += r.searches;
    c.empty += r.empty;
    perCity.set(r.city, c);
  }
  const totals = [...perDate.values()].reduce((a, d) => ({ searches: a.searches + d.searches, empty: a.empty + d.empty }), { searches: 0, empty: 0 });
  const avg = dates.length ? totals.searches / dates.length : 0;
  const days = dates.map((date) => {
    const d = perDate.get(date) ?? { searches: 0, empty: 0 };
    return { date, ...d, free: !busyDates.has(date), hot: d.searches >= 3 && d.searches >= avg * 1.5 };
  });
  const byCity = [...perCity.entries()].map(([city, v]) => ({ city, ...v })).sort((a, b) => b.searches - a.searches);
  return { days, byCity, totals };
}

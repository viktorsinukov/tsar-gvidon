/**
 * Порядок выдачи (ТЗ 4.1): сначала уровень тарифа владельца
 * (Бренд → Приоритет → Старт), сортировка клиента — только внутри уровня.
 */
export const TARIFF_TIER = { brand: 1, priority: 2, start: 3 } as const;
export type SortKey = "price" | "distance" | "popular";

export interface Rankable {
  tariff: keyof typeof TARIFF_TIER;
  total: number;
  distanceKm: number | null;
  steamCount: number;
  id: string;
  /** Платная услуга «Поднять в поиске на 7 дней» — выше внутри своего уровня. */
  boosted?: boolean;
}

export function rank<T extends Rankable>(items: readonly T[], sort: SortKey): T[] {
  const key = (x: T) => (sort === "price" ? x.total : sort === "distance" ? (x.distanceKm ?? Number.MAX_SAFE_INTEGER) : -x.steamCount);
  return [...items].sort(
    (a, b) => TARIFF_TIER[a.tariff] - TARIFF_TIER[b.tariff] || Number(Boolean(b.boosted)) - Number(Boolean(a.boosted)) || key(a) - key(b) || a.id.localeCompare(b.id),
  );
}

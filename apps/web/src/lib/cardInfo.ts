/**
 * Подписи и плашки карточки бани (главная и поиск) — одинаково в обоих местах.
 * Плашки говорят об отличиях бани, а не повторяют бренд на каждой карточке.
 */
export interface CardChip {
  text: string;
  tone: "brand" | "new" | "tub" | "top";
}

export const CHIP_STYLE: Record<CardChip["tone"], { background: string; color: string }> = {
  brand: { background: "#15263b", color: "#f0c46a" },
  new: { background: "#2f5a3a", color: "#ffffff" },
  tub: { background: "#f3e9d8", color: "#15263b" },
  top: { background: "#c9962f", color: "#15263b" },
};

/** «рядом с вами» вместо «0 км», «меньше 1 км», дальше — округлённые километры. */
export function distanceText(km: number | null, suffix = "от вас"): string | null {
  if (km === null) return null;
  if (km < 0.5) return "рядом с вами";
  if (km < 1) return `меньше 1 км ${suffix}`;
  return `${Math.round(km)} км ${suffix}`;
}

/** До двух плашек: отметка тарифа «Бренд» (маленькая), «Новинка», «Рейтинг 4,8+», «Есть купель». */
export function cardChips(r: { tariff: string; isNew: boolean; type: string; extraCats: string[] }, rating?: { avg: number; count: number } | null): CardChip[] {
  const chips: CardChip[] = [];
  if (r.tariff === "brand") chips.push({ text: "♛ Гвидон", tone: "brand" });
  if (rating && rating.count >= 2 && rating.avg >= 4.8) chips.push({ text: "Рейтинг 4,8+", tone: "top" });
  else if (r.isNew || !rating) chips.push({ text: "Новинка", tone: "new" });
  if (r.type !== "hot_tub" && r.extraCats.includes("tub")) chips.push({ text: "Есть купель", tone: "tub" });
  return chips.slice(0, 2);
}

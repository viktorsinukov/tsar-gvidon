/**
 * Готовность бани к отправке на модерацию (ТЗ 6.2).
 * Возвращает список того, чего не хватает, — показываем владельцу по шагам мастера.
 */
import type { DailyPrices, HourlyPricing } from "../pricing/rental";

export const MIN_PHOTOS = 3;
export const MAX_PHOTOS = 20;

export interface BathDraft {
  title: string;
  type: string | null;
  year: number | null;
  capacity: number | null;
  prices: DailyPrices | null;
  hourly: HourlyPricing | null;
  photos: number;
  deposit: number | null;
  cleaningFee: number | null;
  selfPickup: boolean;
  hasBasePoint: boolean;
  zoneRadiusKm: number | null;
  deliveryWindows: number;
}

export type Step = "basics" | "inside" | "kit" | "rules" | "delivery";

export interface Missing {
  step: Step;
  field: string;
  message: string;
}

export function missingForSubmit(b: BathDraft): Missing[] {
  const m: Missing[] = [];
  if (b.title.trim().length < 3) m.push({ step: "basics", field: "title", message: "Название — от 3 символов" });
  if (!b.type) m.push({ step: "basics", field: "type", message: "Выберите тип" });
  if (b.photos < MIN_PHOTOS) m.push({ step: "basics", field: "photos", message: `Нужно минимум ${MIN_PHOTOS} фото` });
  if (!b.prices || b.prices.day1 <= 0) m.push({ step: "basics", field: "prices", message: "Укажите цену суток" });
  if (!b.year) m.push({ step: "inside", field: "year", message: "Укажите год выпуска" });
  if (!b.capacity) m.push({ step: "inside", field: "capacity", message: "Укажите вместимость" });
  if (b.deposit === null) m.push({ step: "rules", field: "deposit", message: "Укажите залог (можно 0)" });
  if (b.cleaningFee === null) m.push({ step: "rules", field: "cleaningFee", message: "Укажите сумму за уборку (можно 0)" });
  const deliveryReady = b.hasBasePoint && (b.zoneRadiusKm ?? 0) > 0 && b.deliveryWindows > 0;
  if (!deliveryReady && !b.selfPickup) {
    m.push({ step: "delivery", field: "delivery", message: "Настройте доставку (точка, радиус, окна) или включите самовывоз" });
  }
  return m;
}

/**
 * Стоимость аренды бани (ТЗ 4, 5.2, 6.2).
 *
 * Посуточно: цена суток зависит от длины аренды — 1, 2 или от 3 суток.
 *   N суток × цена ступени. Пример 10 000 / 9 000 / 7 000: 1 сут = 10 000, 2 = 18 000, 3 = 21 000.
 *   Неполные сутки округляются вверх.
 *
 * Почасово (если владелец включил): пакет на минимальное число часов + доп. часы.
 *   С 5-го по 12-й час — сниженная цена часа (если задана).
 *   Свыше 12 часов — считается как сутки.
 *   Почасовой заказ никогда не дороже суток.
 */
import { assertNonNegative, MoneyError, type Kopecks } from "../money/money";

export interface DailyPrices {
  day1: Kopecks;
  day2: Kopecks;
  day3plus: Kopecks;
}

export interface HourlyPricing {
  minHours: number;
  packagePrice: Kopecks;
  extraHourPrice: Kopecks;
  /** Цена часа с 5-го по 12-й; null — без снижения. */
  reducedHourPrice: Kopecks | null;
}

export const HOURLY_MIN_HOURS_RANGE = { min: 1, max: 6 } as const;
export const HOURLY_MAX_HOURS = 12;
export const REDUCED_FROM_HOUR = 5;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export function rentalDays(start: Date, end: Date): number {
  const ms = end.getTime() - start.getTime();
  if (!Number.isFinite(ms) || ms <= 0) throw new MoneyError("rental end must be after start");
  return Math.ceil(ms / DAY_MS);
}

export function rentalHours(start: Date, end: Date): number {
  const ms = end.getTime() - start.getTime();
  if (!Number.isFinite(ms) || ms <= 0) throw new MoneyError("rental end must be after start");
  return Math.ceil(ms / HOUR_MS);
}

export function dailyRate(prices: DailyPrices, days: number): Kopecks {
  if (!Number.isInteger(days) || days < 1) throw new MoneyError("days must be a positive integer");
  if (days === 1) return prices.day1;
  if (days === 2) return prices.day2;
  return prices.day3plus;
}

export function dailyTotal(prices: DailyPrices, days: number): Kopecks {
  validateDailyPrices(prices);
  return dailyRate(prices, days) * days;
}

/** Цена почасового заказа без ограничения «не дороже суток». */
function rawHourly(p: HourlyPricing, hours: number): Kopecks {
  let total = p.packagePrice;
  for (let h = p.minHours + 1; h <= hours; h++) {
    const reduced = h >= REDUCED_FROM_HOUR && p.reducedHourPrice !== null;
    total += reduced ? (p.reducedHourPrice as Kopecks) : p.extraHourPrice;
  }
  return total;
}

export interface RentalQuote {
  mode: "daily" | "hourly";
  units: number;
  unitPrice: Kopecks | null;
  total: Kopecks;
  /** true, если почасовая упёрлась в цену суток или перешла в сутки после 12 ч. */
  cappedToDay: boolean;
}

export function quoteDaily(prices: DailyPrices, start: Date, end: Date): RentalQuote {
  const days = rentalDays(start, end);
  return { mode: "daily", units: days, unitPrice: dailyRate(prices, days), total: dailyTotal(prices, days), cappedToDay: false };
}

export function quoteHourly(prices: DailyPrices, hourly: HourlyPricing, hours: number): RentalQuote {
  validateDailyPrices(prices);
  validateHourlyPricing(hourly);
  if (!Number.isInteger(hours) || hours < 1) throw new MoneyError("hours must be a positive integer");
  if (hours < hourly.minHours) throw new MoneyError(`minimum order is ${hourly.minHours} h`);
  if (hours > HOURLY_MAX_HOURS) {
    return { mode: "daily", units: 1, unitPrice: prices.day1, total: prices.day1, cappedToDay: true };
  }
  const raw = rawHourly(hourly, hours);
  const total = Math.min(raw, prices.day1);
  return { mode: "hourly", units: hours, unitPrice: null, total, cappedToDay: raw > prices.day1 };
}

export function validateDailyPrices(p: DailyPrices): void {
  assertNonNegative(p.day1, "day1");
  assertNonNegative(p.day2, "day2");
  assertNonNegative(p.day3plus, "day3plus");
  if (p.day1 === 0) throw new MoneyError("day1 price must be > 0");
}

export function validateHourlyPricing(p: HourlyPricing): void {
  if (!Number.isInteger(p.minHours) || p.minHours < HOURLY_MIN_HOURS_RANGE.min || p.minHours > HOURLY_MIN_HOURS_RANGE.max) {
    throw new MoneyError(`minHours must be ${HOURLY_MIN_HOURS_RANGE.min}..${HOURLY_MIN_HOURS_RANGE.max}`);
  }
  assertNonNegative(p.packagePrice, "packagePrice");
  assertNonNegative(p.extraHourPrice, "extraHourPrice");
  if (p.reducedHourPrice !== null) assertNonNegative(p.reducedHourPrice, "reducedHourPrice");
}

/**
 * Проверка для формы владельца (6.2): при каких часах почасовая дороже суток.
 * Возвращает список часов, где сработает ограничение, — показываем предупреждение.
 */
export function hourlyExceedsDay(prices: DailyPrices, hourly: HourlyPricing): number[] {
  validateDailyPrices(prices);
  validateHourlyPricing(hourly);
  const hours: number[] = [];
  for (let h = hourly.minHours; h <= HOURLY_MAX_HOURS; h++) {
    if (rawHourly(hourly, h) > prices.day1) hours.push(h);
  }
  return hours;
}

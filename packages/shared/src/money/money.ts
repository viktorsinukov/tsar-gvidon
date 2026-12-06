/**
 * Деньги храним и считаем только целыми копейками (ТЗ, раздел 13).
 * Проценты задаём в базисных пунктах: 1 % = 100 б.п., 7,5 % = 750 б.п.
 * Это исключает ошибки округления float.
 */

export type Kopecks = number;
export type BasisPoints = number;

export class MoneyError extends Error {
  override name = "MoneyError";
}

export function assertKopecks(value: number, label = "amount"): asserts value is Kopecks {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`${label} must be a safe integer number of kopecks, got ${value}`);
  }
}

export function assertNonNegative(value: number, label = "amount"): void {
  assertKopecks(value, label);
  if (value < 0) throw new MoneyError(`${label} must be >= 0, got ${value}`);
}

export function assertBasisPoints(bp: number, label = "rate"): asserts bp is BasisPoints {
  if (!Number.isInteger(bp) || bp < 0 || bp > 10_000) {
    throw new MoneyError(`${label} must be integer basis points 0..10000, got ${bp}`);
  }
}

export function rub(rubles: number): Kopecks {
  const k = Math.round(rubles * 100);
  assertKopecks(k);
  return k;
}

/**
 * Доля от суммы с округлением до копейки «половина вверх» (для неотрицательных сумм).
 * percentOf(135000, 1000) === 13500 → 10 % от 1 350 ₽ = 135 ₽.
 */
export function percentOf(amount: Kopecks, bp: BasisPoints): Kopecks {
  assertNonNegative(amount);
  assertBasisPoints(bp);
  // amount <= 2^53 / 10_000 гарантирует отсутствие переполнения для реальных сумм.
  if (amount > Number.MAX_SAFE_INTEGER / 10_000) {
    throw new MoneyError("amount too large for percent calculation");
  }
  return Math.floor((amount * bp + 5_000) / 10_000);
}

export function sum(values: readonly Kopecks[]): Kopecks {
  let total = 0;
  for (const v of values) {
    assertKopecks(v);
    total += v;
  }
  assertKopecks(total, "sum");
  return total;
}

/**
 * Делит сумму пропорционально весам без потери копеек (метод наибольших остатков).
 * Сумма результата всегда равна amount.
 */
export function allocate(amount: Kopecks, weights: readonly number[]): Kopecks[] {
  assertNonNegative(amount);
  if (weights.length === 0) throw new MoneyError("weights must not be empty");
  for (const w of weights) {
    if (!Number.isSafeInteger(w) || w < 0) throw new MoneyError("weights must be non-negative integers");
  }
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  if (totalWeight === 0) {
    if (amount === 0) return weights.map(() => 0);
    throw new MoneyError("cannot allocate a non-zero amount over zero weights");
  }
  const raw = weights.map((w) => (amount * w) / totalWeight);
  const result = raw.map((r) => Math.floor(r));
  let remainder = amount - result.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (remainder <= 0) break;
    result[i] = (result[i] ?? 0) + 1;
    remainder -= 1;
  }
  return result;
}

/** «12 345,67 ₽» — для писем и PDF; в интерфейсе копейки обычно не показываем. */
export function formatRub(amount: Kopecks, opts: { kopecks?: boolean } = {}): string {
  assertKopecks(amount);
  const sign = amount < 0 ? "−" : "";
  const abs = Math.abs(amount);
  const rubles = Math.floor(abs / 100);
  const kop = abs % 100;
  const grouped = rubles.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const showKop = opts.kopecks ?? kop !== 0;
  return `${sign}${grouped}${showKop ? "," + kop.toString().padStart(2, "0") : ""} ₽`;
}

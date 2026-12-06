/**
 * ИНН (ТЗ 6.1): 10 цифр — организация (ООО), 12 цифр — физлицо, самозанятый, ИП.
 * Проверяются контрольные цифры, поэтому опечатку видно сразу.
 */
import type { LegalFormCode } from "./legalForm";

const W10 = [2, 4, 10, 3, 5, 9, 4, 6, 8];
const W11 = [7, 2, 4, 10, 3, 5, 9, 4, 6, 8];
const W12 = [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8];

function check(digits: number[], weights: number[]): number {
  return (weights.reduce((s, w, i) => s + w * (digits[i] as number), 0) % 11) % 10;
}

export function isValidInn(input: string): boolean {
  if (!/^\d{10}$|^\d{12}$/.test(input)) return false;
  if (/^0+$/.test(input)) return false;
  const d = [...input].map(Number);
  if (d.length === 10) return check(d, W10) === d[9];
  return check(d, W11) === d[10] && check(d, W12) === d[11];
}

/** Длина ИНН должна соответствовать правовому статусу. */
export function innMatchesLegalForm(inn: string, form: LegalFormCode): boolean {
  if (!isValidInn(inn)) return false;
  return form === "llc" ? inn.length === 10 : inn.length === 12;
}

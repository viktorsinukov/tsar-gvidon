/**
 * Телефоны: нормализация, маска и правило открытия (ТЗ 1, 13).
 * Телефон стороны не передаётся в API раньше чем за 3 ч до доставки —
 * сервер вызывает canRevealPhone() перед сериализацией ответа.
 */
import { DEFAULT_SETTINGS } from "../settings";

/** Приводит российский мобильный номер к виду +79XXXXXXXXX. Возвращает null, если номер невалиден. */
export function normalizeRuPhone(input: string): string | null {
  if (input.length > 32) return null;
  const digits = input.replace(/\D/g, "");
  let d = digits;
  if (d.length === 11 && (d.startsWith("8") || d.startsWith("7"))) d = d.slice(1);
  if (d.length !== 10) return null;
  if (!d.startsWith("9")) return null;
  return `+7${d}`;
}

/** «+7 9•• •••-••-14» — как в списках и таблицах (ТЗ 13). */
export function maskPhone(normalized: string): string {
  const m = /^\+7(\d{10})$/.exec(normalized);
  if (!m) return "•••";
  const d = m[1] as string;
  return `+7 ${d[0]}•• •••-••-${d.slice(8)}`;
}

export function canRevealPhone(
  now: Date,
  deliveryAt: Date,
  hoursBefore: number = DEFAULT_SETTINGS.timers.phonesOpenBeforeHours,
): boolean {
  return now.getTime() >= deliveryAt.getTime() - hoursBefore * 3_600_000;
}

export function phoneForViewer(normalized: string, now: Date, deliveryAt: Date): { phone: string; revealed: boolean } {
  return canRevealPhone(now, deliveryAt)
    ? { phone: normalized, revealed: true }
    : { phone: maskPhone(normalized), revealed: false };
}

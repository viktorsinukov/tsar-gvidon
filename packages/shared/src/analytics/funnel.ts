/**
 * Воронка (ТЗ 11): поиск → карточка → оформление → заявка → подтверждение → завершение.
 * Счётчики просмотров — по дням без cookies; заявки и исходы — из заказов.
 */
export const VIEW_METRICS = ["search", "bath_view", "checkout_view"] as const;
export type ViewMetric = (typeof VIEW_METRICS)[number];

const BOT = /bot|crawl|spider|slurp|bingpreview|yandex(?!browser)|mediapartners|facebookexternalhit|curl|wget|python-requests|httpclient|go-http|java\//i;

/** Боты и служебные клиенты не считаются; без User-Agent — тоже. */
export function isHumanAgent(ua: string | null): boolean {
  return !!ua && ua.length > 10 && !BOT.test(ua);
}

/** Московские сутки в формате YYYY-MM-DD. */
export function mskDay(now: Date): string {
  return new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}

export interface FunnelStep {
  key: string;
  label: string;
  value: number;
  /** Доля от предыдущего шага, % (одна цифра после запятой). */
  fromPrev: number | null;
}

export function buildFunnel(values: { search: number; bath_view: number; checkout_view: number; created: number; confirmed: number; completed: number }): FunnelStep[] {
  const steps: [string, string, number][] = [
    ["search", "Поиски", values.search],
    ["bath_view", "Просмотры карточек", values.bath_view],
    ["checkout_view", "Оформление заказа", values.checkout_view],
    ["created", "Заявки", values.created],
    ["confirmed", "Подтверждены владельцем", values.confirmed],
    ["completed", "Завершены", values.completed],
  ];
  return steps.map(([key, label, value], i) => {
    const prev = i > 0 ? steps[i - 1]![2] : null;
    return { key, label, value, fromPrev: prev === null ? null : prev > 0 ? Math.round((value / prev) * 1000) / 10 : null };
  });
}

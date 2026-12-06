/** «12 345 ₽» из копеек — без копеек, как в интерфейсе. */
export function rub(kopecks: number): string {
  return `${Math.round(kopecks / 100).toLocaleString("ru-RU")} ₽`;
}

/** «сб, 19 дек., 12:00» по Москве. */
export function dt(iso: string | Date): string {
  return new Date(iso).toLocaleString("ru-RU", { timeZone: "Europe/Moscow", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function km(v: number | null): string {
  return v === null ? "" : `${v < 10 ? v.toFixed(1) : Math.round(v)} км`;
}

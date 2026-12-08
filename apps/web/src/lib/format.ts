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

const dmFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "short" });

/** «20 дек» по Москве, без точки сокращения. */
export function dayMon(d: Date): string {
  return dmFmt.format(d).replace(".", "");
}

/** «20–21 дек» или «31 дек – 2 янв»: короткий диапазон дат брони. */
export function shortRange(from: Date, to: Date): string {
  const a = dayMon(from);
  const b = dayMon(to);
  const [da, ma] = a.split(" ");
  const mb = b.split(" ")[1];
  if (a === b) return a;
  return ma === mb ? `${da}–${b}` : `${a} – ${b}`;
}

/** «12:00» по Москве. */
export function hm(d: Date): string {
  return d.toLocaleTimeString("ru-RU", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit" });
}

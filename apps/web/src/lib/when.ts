/** «через 1 ч 20 мин», «завтра», «через 3 дня», «идёт» — сколько осталось до рейса (по Москве). */
export function untilText(at: Date, now = new Date()): string {
  const ms = at.getTime() - now.getTime();
  if (ms <= 0) return "идёт";
  const min = Math.round(ms / 60_000);
  if (min < 24 * 60) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (mskDay(at) !== mskDay(now) && mskDay(at) === mskDay(new Date(now.getTime() + 86_400_000))) return "завтра";
    return h ? `через ${h} ч${m ? ` ${m} мин` : ""}` : `через ${m} мин`;
  }
  const days = Math.round((Date.parse(mskDay(at)) - Date.parse(mskDay(now))) / 86_400_000);
  if (days === 1) return "завтра";
  const word = days % 10 === 1 && days % 100 !== 11 ? "день" : [2, 3, 4].includes(days % 10) && ![12, 13, 14].includes(days % 100) ? "дня" : "дней";
  return `через ${days} ${word}`;
}

/** Дата по Москве в виде YYYY-MM-DD. */
export function mskDay(d: Date): string {
  return new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}

/** Минуты в пути по дороге: в среднем 40 км/ч с прицепом, не меньше 10 минут. */
export function driveMinutes(km: number): number {
  return Math.max(10, Math.round((km / 40) * 60));
}

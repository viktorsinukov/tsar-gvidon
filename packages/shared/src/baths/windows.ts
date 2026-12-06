/**
 * Окна доставки и забора по каждой бане (ТЗ 6.2): по дням недели, в минутах от полуночи.
 * Время вне окон — «ночная» доставка с надбавкой.
 */
export interface DeliveryWindow {
  /** 1 = понедельник … 7 = воскресенье */
  weekday: number;
  from: number;
  to: number;
}

export function sanitizeWindows(input: unknown): DeliveryWindow[] {
  if (!Array.isArray(input)) return [];
  const out: DeliveryWindow[] = [];
  for (const w of input.slice(0, 50)) {
    if (!w || typeof w !== "object") continue;
    const { weekday, from, to } = w as Record<string, unknown>;
    if (![weekday, from, to].every((v) => typeof v === "number" && Number.isInteger(v))) continue;
    const wd = weekday as number;
    const f = from as number;
    const t = to as number;
    if (wd < 1 || wd > 7 || f < 0 || t > 1440 || f >= t) continue;
    out.push({ weekday: wd, from: f, to: t });
  }
  return out.sort((a, b) => a.weekday - b.weekday || a.from - b.from);
}

export function parseHHMM(s: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  return m ? Number(m[1]) * 60 + Number(m[2]) : s === "24:00" ? 1440 : null;
}

export function formatHHMM(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** Попадает ли момент (день недели и минута) в одно из окон. */
export function inWindow(windows: readonly DeliveryWindow[], weekday: number, minute: number): boolean {
  return windows.some((w) => w.weekday === weekday && minute >= w.from && minute < w.to);
}

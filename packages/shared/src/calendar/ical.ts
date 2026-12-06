/**
 * iCalendar (RFC 5545): экспорт занятости бани и разбор внешних календарей (Авито, Google, Яндекс).
 * Только то, что нужно для занятости: VEVENT с DTSTART/DTEND, без повторов (RRULE игнорируется).
 */
import { MSK_OFFSET_MIN } from "../booking/quote";

export interface IcsEvent {
  uid: string;
  start: Date;
  end: Date;
  summary: string;
}

/** Развернуть «сложенные» строки (продолжение начинается с пробела или табуляции). */
function unfold(text: string): string[] {
  return text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

function unescape(v: string): string {
  return v.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1");
}

/** Дата или дата-время iCal → Date. Без Z и без известного пояса — считаем московским временем. */
export function parseIcsDate(value: string, params: string): Date | null {
  const d = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  const off = MSK_OFFSET_MIN * 60_000;
  if (d || /VALUE=DATE(?!-)/i.test(params)) {
    const m = d ?? /^(\d{4})(\d{2})(\d{2})/.exec(value);
    if (!m) return null;
    return new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!) - off);
  }
  const t = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
  if (!t) return null;
  const utc = Date.UTC(+t[1]!, +t[2]! - 1, +t[3]!, +t[4]!, +t[5]!, +t[6]!);
  return new Date(t[7] === "Z" ? utc : utc - off);
}

/** Разбор календаря. Ошибочные события пропускаются; лимит — 2000 событий. */
export function parseIcs(text: string, limit = 2000): IcsEvent[] {
  const out: IcsEvent[] = [];
  let cur: { uid?: string; start?: Date | null; end?: Date | null; summary?: string; cancelled?: boolean; allDay?: boolean } | null = null;
  for (const raw of unfold(text)) {
    const line = raw.trimEnd();
    if (line === "BEGIN:VEVENT") cur = {};
    else if (line === "END:VEVENT" && cur) {
      let end = cur.end ?? null;
      if (cur.start && !end) end = new Date(cur.start.getTime() + (cur.allDay ? 86_400_000 : 3_600_000));
      if (cur.start && end && end > cur.start && !cur.cancelled) out.push({ uid: cur.uid ?? `${cur.start.getTime()}`, start: cur.start, end, summary: cur.summary ?? "" });
      cur = null;
      if (out.length >= limit) break;
    } else if (cur) {
      const idx = line.indexOf(":");
      if (idx < 0) continue;
      const [name, ...params] = line.slice(0, idx).split(";");
      const value = line.slice(idx + 1);
      const p = params.join(";");
      switch (name?.toUpperCase()) {
        case "UID":
          cur.uid = value.slice(0, 200);
          break;
        case "DTSTART":
          cur.start = parseIcsDate(value, p);
          cur.allDay = /^\d{8}$/.test(value);
          break;
        case "DTEND":
          cur.end = parseIcsDate(value, p);
          break;
        case "SUMMARY":
          cur.summary = unescape(value).slice(0, 200);
          break;
        case "STATUS":
          cur.cancelled = value.toUpperCase() === "CANCELLED";
          break;
      }
    }
  }
  return out;
}

/** Слить пересекающиеся и смежные интервалы (в базе пересечения запрещены). */
export function mergeIntervals(items: readonly { start: Date; end: Date }[]): { start: Date; end: Date }[] {
  const sorted = [...items].sort((a, b) => a.start.getTime() - b.start.getTime());
  const out: { start: Date; end: Date }[] = [];
  for (const it of sorted) {
    const last = out.at(-1);
    if (last && it.start.getTime() <= last.end.getTime()) {
      if (it.end > last.end) last.end = it.end;
    } else out.push({ start: it.start, end: it.end });
  }
  return out;
}

const escape = (v: string) => v.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Сложить строку по 75 октетов (RFC 5545, 3.1). */
function fold(line: string): string {
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > 75) {
      out.push(cur);
      cur = " ";
      bytes = 1;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join("\r\n");
}

/** Экспорт занятости: без данных клиентов — только «Бронь» или «Закрыто». */
export function buildIcs(calName: string, events: readonly IcsEvent[], now = new Date()): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tsar Gvidon//Calendar//RU", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${escape(calName)}`, "X-WR-TIMEZONE:Europe/Moscow"];
  for (const e of events) {
    lines.push("BEGIN:VEVENT", `UID:${escape(e.uid)}`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end)}`, `SUMMARY:${escape(e.summary)}`, "TRANSP:OPAQUE", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

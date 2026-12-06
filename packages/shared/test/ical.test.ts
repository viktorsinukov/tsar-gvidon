import { test } from "node:test";
import assert from "node:assert/strict";
import { buildIcs, mergeIntervals, parseIcs, parseIcsDate } from "../src/calendar/ical";
import { allowedCalendarUrl, isPublicIp } from "../src/net/ssrf";

test("даты iCal: весь день — с полуночи по Москве, UTC и местное время", () => {
  assert.equal(parseIcsDate("20261210", "VALUE=DATE")!.toISOString(), "2026-12-09T21:00:00.000Z");
  assert.equal(parseIcsDate("20261210T120000Z", "")!.toISOString(), "2026-12-10T12:00:00.000Z");
  assert.equal(parseIcsDate("20261210T120000", "TZID=Europe/Moscow")!.toISOString(), "2026-12-10T09:00:00.000Z");
  assert.equal(parseIcsDate("мусор", ""), null);
});

test("разбор календаря Авито/Google: сложенные строки, отменённые и битые события пропускаются", () => {
  const ics = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT",
    "UID:a1",
    "DTSTART;VALUE=DATE:20261210",
    "DTEND;VALUE=DATE:20261212",
    "SUMMARY:Бронь с Ави",
    " то",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:a2",
    "DTSTART:20261215T090000Z",
    "DTEND:20261215T180000Z",
    "STATUS:CANCELLED",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:a3",
    "DTSTART:20261220T090000Z",
    "DTEND:20261219T090000Z",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:a4",
    "DTSTART;VALUE=DATE:20261225",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const ev = parseIcs(ics);
  assert.equal(ev.length, 2);
  assert.equal(ev[0]!.summary, "Бронь с Авито");
  assert.equal(ev[0]!.end.toISOString(), "2026-12-11T21:00:00.000Z");
  assert.equal(ev[1]!.uid, "a4");
  assert.equal(ev[1]!.end.getTime() - ev[1]!.start.getTime(), 86_400_000);
});

test("слияние пересекающихся интервалов", () => {
  const d = (h: number) => new Date(Date.UTC(2026, 11, 10, h));
  const m = mergeIntervals([
    { start: d(10), end: d(12) },
    { start: d(0), end: d(5) },
    { start: d(5), end: d(6) },
    { start: d(11), end: d(14) },
  ]);
  assert.deepEqual(
    m.map((x) => [x.start.getUTCHours(), x.end.getUTCHours()]),
    [
      [0, 6],
      [10, 14],
    ],
  );
});

test("экспорт: экранирование, сложение длинных строк, разбирается обратно", () => {
  const ics = buildIcs("Баня «Кедр», Истра; тест", [{ uid: "x@gvidon", start: new Date("2026-12-10T09:00:00Z"), end: new Date("2026-12-11T09:00:00Z"), summary: "Бронь ".repeat(30) }], new Date("2026-12-01T00:00:00Z"));
  assert.ok(ics.includes("X-WR-CALNAME:Баня «Кедр»\\, Истра\; тест"));
  assert.ok(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75));
  const back = parseIcs(ics);
  assert.equal(back.length, 1);
  assert.equal(back[0]!.start.toISOString(), "2026-12-10T09:00:00.000Z");
});

test("SSRF: только https и доменные имена, внутренние адреса запрещены", () => {
  assert.ok(allowedCalendarUrl("https://calendar.google.com/calendar/ical/x/basic.ics"));
  for (const u of ["http://example.com/a.ics", "https://127.0.0.1/a.ics", "https://[::1]/a", "https://localhost/a", "https://user:p@example.com/a", "https://example.com:8443/a", "file:///etc/passwd", "нечто"]) assert.equal(allowedCalendarUrl(u), null, u);
  for (const ip of ["10.0.0.1", "127.0.0.1", "169.254.169.254", "172.16.5.4", "192.168.1.1", "100.64.0.1", "0.0.0.0", "::1", "fc00::1", "fe80::1", "::ffff:10.0.0.1"]) assert.equal(isPublicIp(ip), false, ip);
  for (const ip of ["77.88.55.88", "8.8.8.8", "2a02:6b8::2:242"]) assert.equal(isPublicIp(ip), true, ip);
});

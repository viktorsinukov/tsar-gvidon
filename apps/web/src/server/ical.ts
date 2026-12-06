import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { lookup } from "node:dns";
import { request } from "node:https";
import type { LookupFunction } from "node:net";
import { prisma } from "@gvidon/db";
import { allowedCalendarUrl, buildIcs, isPublicIp, mergeIntervals, parseIcs, type IcsEvent } from "@gvidon/shared";
import { env } from "./env";

/**
 * Синхронизация календарей (ТЗ 6.3, 16): экспорт занятости по секретной ссылке и импорт внешнего iCal.
 * Импорт защищён от SSRF: только https и доменные имена; каждый разрешённый адрес проверяется
 * прямо при подключении (защита от подмены DNS), переадресации — с той же проверкой, не больше трёх.
 */
const MAX_BYTES = 1_000_000;
const HORIZON_DAYS = 400;

export function icalToken(bathId: string): string {
  return createHmac("sha256", env().SESSION_SECRET).update(`ical:${bathId}`).digest("hex").slice(0, 32);
}

export function icalTokenValid(bathId: string, token: string): boolean {
  const a = Buffer.from(token);
  const b = Buffer.from(icalToken(bathId));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function exportUrl(bathId: string, origin: string): string {
  return `${origin}/api/ical/${bathId}/${icalToken(bathId)}.ics`;
}

const SUMMARY: Record<string, string> = { service_order: "Бронь «Царь Гвидон»", own_order: "Занято", closed: "Закрыто" };

/** Лента занятости бани. Внешние события не отдаём — иначе календари будут бесконечно возвращать их друг другу. */
export async function exportIcs(bathId: string): Promise<string | null> {
  const bath = await prisma.bath.findUnique({ where: { id: bathId }, select: { title: true } });
  if (!bath) return null;
  const now = Date.now();
  const blocks = await prisma.calendarBlock.findMany({
    where: { bathId, kind: { not: "external" }, endsAt: { gt: new Date(now - 30 * 86_400_000) }, startsAt: { lt: new Date(now + HORIZON_DAYS * 86_400_000) } },
    orderBy: { startsAt: "asc" },
    select: { id: true, kind: true, startsAt: true, endsAt: true },
  });
  return buildIcs(
    `${bath.title} — Царь Гвидон`,
    blocks.map((b) => ({ uid: `${b.id}@gvidon`, start: b.startsAt, end: b.endsAt, summary: SUMMARY[b.kind] ?? "Занято" })),
  );
}

/** Проверка адреса при подключении: имя разрешается, и все адреса должны быть публичными. */
function safeLookup(hostname: string, options: { all?: boolean; family?: number }, callback: (...args: unknown[]) => void) {
  lookup(hostname, { family: options.family ?? 0, all: true }, (err, addresses) => {
    if (err) return callback(err);
    if (addresses.length === 0 || addresses.some((a) => !isPublicIp(a.address))) return callback(Object.assign(new Error("blocked_address"), { code: "EBLOCKED" }));
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0]!.address, addresses[0]!.family);
  });
}

function fetchOnce(url: URL): Promise<{ status: number; location?: string; body?: string }> {
  return new Promise((resolve, reject) => {
    const req = request(url, { method: "GET", lookup: safeLookup as unknown as LookupFunction, timeout: 8_000, headers: { "user-agent": "TsarGvidon-Calendar/1.0", accept: "text/calendar, text/plain, */*" } }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        res.resume();
        return resolve({ status, location: res.headers.location });
      }
      if (status !== 200) {
        res.resume();
        return resolve({ status });
      }
      let size = 0;
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => {
        size += c.length;
        if (size > MAX_BYTES) {
          req.destroy(new Error("too_large"));
          return;
        }
        chunks.push(c);
      });
      res.on("end", () => resolve({ status, body: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end();
  });
}

export async function fetchCalendar(raw: string): Promise<string> {
  let url = allowedCalendarUrl(raw);
  for (let hop = 0; hop < 4 && url; hop++) {
    const r = await fetchOnce(url);
    if (r.body !== undefined) return r.body;
    if (!r.location) throw new Error(`http_${r.status}`);
    url = allowedCalendarUrl(new URL(r.location, url).toString());
  }
  throw new Error("bad_url");
}

export interface SyncResult {
  imported: number;
  conflicts: number;
}

/** Заменить будущие внешние отметки бани событиями календаря. Пересечения с бронями сайта пропускаются. */
export async function applyEvents(bathId: string, events: readonly IcsEvent[], now = new Date()): Promise<SyncResult> {
  const horizon = new Date(now.getTime() + HORIZON_DAYS * 86_400_000);
  const intervals = mergeIntervals(events.filter((e) => e.end > now && e.start < horizon).map((e) => ({ start: e.start < now ? now : e.start, end: e.end > horizon ? horizon : e.end })));
  await prisma.calendarBlock.deleteMany({ where: { bathId, kind: "external", endsAt: { gt: now } } });
  let imported = 0;
  let conflicts = 0;
  for (const it of intervals.slice(0, 500)) {
    try {
      await prisma.calendarBlock.create({ data: { bathId, kind: "external", startsAt: it.start, endsAt: it.end, note: "Из внешнего календаря" } });
      imported++;
    } catch (e) {
      if (e instanceof Error && e.message.includes("calendar_blocks_no_overlap")) conflicts++;
      else throw e;
    }
  }
  return { imported, conflicts };
}

function note(r: SyncResult): string | null {
  return r.conflicts > 0 ? `${r.conflicts} событ. пересекаются с бронями или отметками на сайте — проверьте календари` : null;
}

export async function syncBath(bathId: string): Promise<SyncResult | { error: string }> {
  const bath = await prisma.bath.findUnique({ where: { id: bathId }, select: { icalImportUrl: true } });
  if (!bath?.icalImportUrl) return { error: "no_url" };
  try {
    const r = await applyEvents(bathId, parseIcs(await fetchCalendar(bath.icalImportUrl)));
    await prisma.bath.update({ where: { id: bathId }, data: { icalSyncedAt: new Date(), icalSyncNote: note(r) } });
    return r;
  } catch (e) {
    const code = e instanceof Error ? e.message.slice(0, 40) : "error";
    await prisma.bath.update({ where: { id: bathId }, data: { icalSyncedAt: new Date(), icalSyncNote: `Не удалось загрузить календарь (${code})` } });
    return { error: code };
  }
}

export async function importFile(bathId: string, text: string): Promise<SyncResult> {
  const r = await applyEvents(bathId, parseIcs(text));
  await prisma.bath.update({ where: { id: bathId }, data: { icalSyncNote: note(r) } });
  return r;
}

/** Cron: календари, не обновлявшиеся 15 минут. */
export async function syncDue(limit = 20): Promise<number> {
  const due = await prisma.bath.findMany({
    where: { icalImportUrl: { not: null }, status: { not: "hidden" }, OR: [{ icalSyncedAt: null }, { icalSyncedAt: { lt: new Date(Date.now() - 15 * 60_000) } }] },
    select: { id: true },
    take: limit,
  });
  for (const b of due) await syncBath(b.id);
  return due.length;
}

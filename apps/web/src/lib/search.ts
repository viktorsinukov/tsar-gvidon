/**
 * Параметры поиска в адресной строке — общие для главной, выдачи, карточки и оформления.
 * Время вводится по Москве: "2026-12-19T12:00".
 */
import { isValidPoint, type SortKey } from "@gvidon/shared";

export interface SearchQuery {
  addr: string;
  lat: number | null;
  lng: number | null;
  from: string;
  to: string;
  self: boolean;
  type?: string | undefined;
  /** Несколько видов бани (фильтр «Вид бани» в выдаче). */
  types?: string[] | undefined;
  cap?: number | undefined;
  min?: number | undefined; // рубли
  max?: number | undefined; // рубли
  rating?: number | undefined; // не ниже, напр. 4.5
  tub?: boolean | undefined; // у владельца есть чан или купель
  hourly?: boolean | undefined;
  /** Корпоратив: в выдаче галочками выбирают несколько бань и чанов в один заказ. */
  corp?: boolean | undefined;
  sort: SortKey | "rating";
}

const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const TYPES = new Set(["barrel", "quadro", "on_wheels", "hot_tub", "plunge_pool"]);

export function mskToDate(local: string): Date | null {
  if (!LOCAL.test(local)) return null;
  const d = new Date(`${local}:00+03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function dateToMsk(d: Date): string {
  return new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 16);
}

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseQuery(raw: Raw): SearchQuery {
  const lat = Number(one(raw.lat));
  const lng = Number(one(raw.lng));
  const point = one(raw.lat) && one(raw.lng) && isValidPoint(lat, lng);
  const sort = one(raw.sort);
  const cap = Number(one(raw.cap));
  const max = Number(one(raw.max));
  const type = one(raw.type);
  const typesRaw = (Array.isArray(raw.type) ? raw.type : raw.type ? [raw.type] : []).filter((t) => TYPES.has(t));
  const min = Number(one(raw.min));
  const rating = Number(one(raw.rating));
  return {
    addr: one(raw.addr).slice(0, 300),
    lat: point ? lat : null,
    lng: point ? lng : null,
    from: LOCAL.test(one(raw.from)) ? one(raw.from) : "",
    to: LOCAL.test(one(raw.to)) ? one(raw.to) : "",
    self: one(raw.self) === "1",
    type: TYPES.has(type) ? type : undefined,
    types: typesRaw.length > 0 ? [...new Set(typesRaw)] : undefined,
    min: Number.isInteger(min) && min > 0 && min <= 10_000_000 ? min : undefined,
    rating: [4, 4.5, 4.8].includes(rating) ? rating : undefined,
    tub: one(raw.tub) === "1" || undefined,
    cap: Number.isInteger(cap) && cap > 0 && cap <= 100 ? cap : undefined,
    max: Number.isInteger(max) && max > 0 && max <= 10_000_000 ? max : undefined,
    hourly: one(raw.hourly) === "1" || undefined,
    corp: one(raw.corp) === "1" || undefined,
    sort: sort === "distance" || sort === "popular" || sort === "rating" ? sort : "price",
  };
}

export function toParams(q: Partial<SearchQuery>): string {
  const p = new URLSearchParams();
  if (q.addr) p.set("addr", q.addr);
  if (q.lat !== null && q.lat !== undefined) p.set("lat", q.lat.toFixed(5));
  if (q.lng !== null && q.lng !== undefined) p.set("lng", q.lng.toFixed(5));
  if (q.from) p.set("from", q.from);
  if (q.to) p.set("to", q.to);
  if (q.self) p.set("self", "1");
  if (q.types && q.types.length > 0) for (const t of q.types) p.append("type", t);
  else if (q.type) p.set("type", q.type);
  if (q.min) p.set("min", String(q.min));
  if (q.rating) p.set("rating", String(q.rating));
  if (q.tub) p.set("tub", "1");
  if (q.cap) p.set("cap", String(q.cap));
  if (q.max) p.set("max", String(q.max));
  if (q.hourly) p.set("hourly", "1");
  if (q.corp) p.set("corp", "1");
  if (q.sort && q.sort !== "price") p.set("sort", q.sort);
  return p.toString();
}

/** Завтра 12:00 → послезавтра 12:00 по Москве. */
export function defaultPeriod(now = new Date()): { from: string; to: string } {
  const msk = new Date(now.getTime() + 3 * 3_600_000);
  const day = (n: number) => new Date(Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate() + n)).toISOString().slice(0, 10);
  return { from: `${day(1)}T12:00`, to: `${day(2)}T12:00` };
}

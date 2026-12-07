import "server-only";
import { prisma, type Bath } from "@gvidon/db";
import {
  haversineKm,
  MIN_LEAD_HOURS,
  quoteBath,
  rank,
  sanitizeChecklist,
  sanitizeKit,
  sanitizeWindows,
  type BathPricing,
  type HourlyPricing,
  type Quote,
  type SortKey,
} from "@gvidon/shared";
import { basePoint } from "./owner";

/** Цены и условия доставки опубликованной бани — в формате правил расчёта. */
export function pricingOf(b: Bath): BathPricing | null {
  if (b.priceDay1 === null || b.deposit === null) return null;
  const t = (b.deliveryTariff ?? {}) as unknown as Partial<BathPricing["tariff"]>;
  return {
    prices: { day1: b.priceDay1, day2: b.priceDay2 ?? b.priceDay1, day3plus: b.priceDay3plus ?? b.priceDay2 ?? b.priceDay1 },
    hourly: (b.hourly as unknown as HourlyPricing | null) ?? null,
    deposit: b.deposit,
    tariff: { baseFee: t.baseFee ?? 0, freeKm: t.freeKm ?? 0, pricePerKm: t.pricePerKm ?? 0, nightSurcharge: t.nightSurcharge ?? 0 },
    windows: sanitizeWindows(b.deliveryWindows),
    selfPickup: b.selfPickup,
  };
}

export interface SearchParams {
  point: { lat: number; lng: number } | null;
  deliveryAt: Date;
  pickupAt: Date;
  selfPickup: boolean;
  type?: string | undefined;
  minCapacity?: number | undefined;
  maxTotal?: number | undefined; // копейки
  hourlyOnly?: boolean | undefined;
  sort: SortKey;
}

export interface SearchResult {
  id: string;
  title: string;
  type: string;
  capacity: number | null;
  year: number | null;
  steamCount: number;
  photoId: string | null;
  distanceKm: number | null;
  quote: Extract<Quote, { ok: true }>;
  /** Для выдачи по прототипу: сколько фото, город стоянки, точка на схеме, метки. */
  photoCount: number;
  baseCity: string | null;
  base: { lat: number; lng: number } | null;
  tariff: "brand" | "priority" | "start";
  isNew: boolean;
  ownerId: string;
  /** Что ещё есть у владельца: категории допов и есть ли чан/купель. */
  extraCats: string[];
  ownerHasTub: boolean;
}

export type SearchError = "lead_time" | "invalid_period" | "need_point";

/** Время доставки — не раньше чем через 3 часа (владельцу нужно подтвердить и собраться). */
export function checkLeadTime(deliveryAt: Date, now = new Date()): boolean {
  return deliveryAt.getTime() >= now.getTime() + MIN_LEAD_HOURS * 3_600_000;
}

/**
 * Выдача (ТЗ 5.2): только опубликованные бани, у которых адрес в зоне доставки
 * (или самовывоз), даты свободны и время внутри окон (или есть ночная надбавка).
 */
export async function searchBaths(p: SearchParams): Promise<SearchResult[] | SearchError> {
  if (!(p.pickupAt > p.deliveryAt)) return "invalid_period";
  if (!checkLeadTime(p.deliveryAt)) return "lead_time";
  if (!p.selfPickup && !p.point) return "need_point";

  const lng = p.point?.lng ?? 0;
  const lat = p.point?.lat ?? 0;
  const rows = await prisma.$queryRaw<{ id: string; dist_km: number | null; blat: number | null; blng: number | null }[]>`
    SELECT b.id,
           CASE WHEN b.base_point IS NULL THEN NULL ELSE ST_Y(b.base_point::geometry) END AS blat,
           CASE WHEN b.base_point IS NULL THEN NULL ELSE ST_X(b.base_point::geometry) END AS blng,
           CASE WHEN b.base_point IS NULL OR ${p.point === null}::boolean THEN NULL
                ELSE ST_Distance(b.base_point, ST_SetSRID(ST_MakePoint(${lng}::float8, ${lat}::float8), 4326)::geography) / 1000 END AS dist_km
    FROM baths b
    WHERE b.status = 'published'
      AND (CASE WHEN ${p.selfPickup}::boolean THEN b.self_pickup
                ELSE b.delivery_zone IS NOT NULL AND ST_Covers(b.delivery_zone, ST_SetSRID(ST_MakePoint(${lng}::float8, ${lat}::float8), 4326)::geography) END)
      AND NOT EXISTS (
        SELECT 1 FROM calendar_blocks c
        WHERE c.bath_id = b.id AND tstzrange(c.starts_at, c.ends_at, '[)') && tstzrange(${p.deliveryAt}::timestamptz, ${p.pickupAt}::timestamptz, '[)')
      )
    LIMIT 500`;
  if (rows.length === 0) return [];

  const dist = new Map(rows.map((r) => [r.id, r.dist_km === null ? null : Number(r.dist_km)]));
  const basePt = new Map(rows.map((r) => [r.id, r.blat === null || r.blng === null ? null : { lat: Number(r.blat), lng: Number(r.blng) }]));
  const baths = await prisma.bath.findMany({
    where: {
      id: { in: rows.map((r) => r.id) },
      ...(p.type ? { type: p.type as Bath["type"] } : {}),
      ...(p.minCapacity ? { capacity: { gte: p.minCapacity } } : {}),
    },
    include: {
      owner: { select: { partner: { select: { tariff: true } }, extras: { where: { active: true }, select: { category: true } }, baths: { where: { status: "published", type: { in: ["hot_tub", "plunge_pool"] } }, select: { id: true } } } },
      media: { where: { kind: "bath_photo", status: "ready" }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], take: 1, select: { id: true } },
      _count: { select: { media: { where: { kind: "bath_photo", status: "ready" } }, reviews: { where: { status: "published" } } } },
    },
  });

  const now = new Date();
  const boosts = new Set(
    (await prisma.bathBoost.findMany({ where: { bathId: { in: baths.map((b) => b.id) }, startsAt: { lte: now }, endsAt: { gt: now } }, select: { bathId: true } })).map((b) => b.bathId),
  );
  const results: (SearchResult & { total: number; boosted: boolean })[] = [];
  const monthAgo = Date.now() - 30 * 86_400_000;
  for (const b of baths) {
    const pricing = pricingOf(b);
    if (!pricing) continue;
    if (p.hourlyOnly && !pricing.hourly) continue;
    const straightKm = dist.get(b.id) ?? null;
    const quote = quoteBath(pricing, { deliveryAt: p.deliveryAt, pickupAt: p.pickupAt, selfPickup: p.selfPickup, straightKm });
    if (!quote.ok) continue;
    if (p.maxTotal && quote.orderTotal > p.maxTotal) continue;
    results.push({
      id: b.id,
      title: b.title,
      type: b.type,
      capacity: b.capacity,
      year: b.year,
      steamCount: b.steamCount,
      photoId: b.media[0]?.id ?? null,
      distanceKm: straightKm,
      quote,
      photoCount: b._count.media,
      baseCity: b.baseAddress ? (b.baseAddress.split(",")[0] ?? "").trim() || null : null,
      base: basePt.get(b.id) ?? null,
      isNew: b._count.reviews === 0 && (b.publishedAt?.getTime() ?? 0) > monthAgo,
      ownerId: b.ownerId,
      extraCats: [...new Set(b.owner.extras.map((e) => e.category))],
      ownerHasTub: b.owner.baths.some((x) => x.id !== b.id) || b.owner.extras.some((e) => e.category === "tub"),
      tariff: b.owner.partner?.tariff ?? "start",
      total: quote.orderTotal,
      boosted: boosts.has(b.id),
    });
  }
  return rank(results, p.sort);
}

export interface PublicBath {
  id: string;
  ownerId: string;
  title: string;
  type: string;
  description: string;
  year: number | null;
  capacity: number | null;
  sizeText: string | null;
  material: string | null;
  steamCount: number;
  checklist: ReturnType<typeof sanitizeChecklist>;
  kit: ReturnType<typeof sanitizeKit>;
  rules: string | null;
  cleaningFee: number;
  photos: string[];
  pricing: BathPricing;
  extras: { id: string; category: string; title: string; note: string | null; price: number }[];
  busy: { from: string; to: string }[];
  reviewGift: string | null;
  owner: { tariff: "brand" | "priority" | "start"; verified: boolean; showExtras: boolean };
  publishedAt: Date | null;
  baseAddress: string | null;
  radiusKm: number | null;
  point: { lat: number; lng: number } | null;
}

/** Публичная карточка: только опубликованная баня, без персональных данных владельца. */
export async function publicBath(id: string): Promise<PublicBath | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const b = await prisma.bath.findFirst({
    where: { id, status: "published" },
    include: {
      media: { where: { kind: "bath_photo", status: "ready" }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true } },
      owner: { select: { partner: { select: { tariff: true, status: true } } } },
    },
  });
  if (!b) return null;
  const pricing = pricingOf(b);
  if (!pricing) return null;
  const now = new Date();
  const [extras, busy, point, showExtras] = await Promise.all([
    prisma.ownerExtra.findMany({ where: { ownerId: b.ownerId, active: true }, orderBy: [{ category: "asc" }, { price: "asc" }], select: { id: true, category: true, title: true, note: true, price: true } }),
    prisma.calendarBlock.findMany({
      where: { bathId: b.id, endsAt: { gt: now }, startsAt: { lt: new Date(now.getTime() + 120 * 86_400_000) } },
      orderBy: { startsAt: "asc" },
      select: { startsAt: true, endsAt: true },
    }),
    basePoint(b.id),
    prisma.ownerService.findFirst({ where: { ownerId: b.ownerId, code: "show_extras", active: true }, select: { id: true } }),
  ]);
  return {
    id: b.id,
    ownerId: b.ownerId,
    title: b.title,
    type: b.type,
    description: b.description ?? "",
    year: b.year,
    capacity: b.capacity,
    sizeText: b.sizeText,
    material: b.material,
    steamCount: b.steamCount,
    checklist: sanitizeChecklist(b.checklist),
    kit: sanitizeKit(b.kit),
    rules: b.rules,
    cleaningFee: b.cleaningFee ?? 0,
    photos: b.media.map((m) => m.id),
    pricing,
    extras,
    busy: busy.map((x) => ({ from: x.startsAt.toISOString(), to: x.endsAt.toISOString() })),
    baseAddress: b.baseAddress,
    radiusKm: b.zoneRadiusKm,
    point,
    reviewGift: b.reviewGift,
    owner: { tariff: b.owner.partner?.tariff ?? "start", verified: b.owner.partner?.status === "verified", showExtras: Boolean(showExtras) },
    publishedAt: b.publishedAt,
  };
}

/** Расстояние от стоянки бани до адреса клиента (для расчёта доставки). */
export function straightKmFor(bath: PublicBath, point: { lat: number; lng: number } | null): number | null {
  return bath.point && point ? haversineKm(bath.point, point) : null;
}

/** Попадает ли адрес в зону доставки бани (проверка в PostGIS). */
export async function inDeliveryZone(bathId: string, point: { lat: number; lng: number }): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ ok: boolean }[]>`
    SELECT ST_Covers(delivery_zone, ST_SetSRID(ST_MakePoint(${point.lng}::float8, ${point.lat}::float8), 4326)::geography) AS ok
    FROM baths WHERE id = ${bathId}::uuid AND delivery_zone IS NOT NULL`;
  return rows[0]?.ok === true;
}

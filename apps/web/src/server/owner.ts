import "server-only";
import { prisma, type Bath } from "@gvidon/db";
import {
  missingForSubmit,
  sanitizeChecklist,
  sanitizeKit,
  sanitizeWindows,
  type BathDraft,
  type Checklist,
  type DeliveryWindow,
  type HourlyPricing,
  type KitEntry,
  type Missing,
} from "@gvidon/shared";
import { currentSession, type CurrentSession } from "./session";

export interface OwnerContext {
  session: CurrentSession;
  partnerStatus: string;
}

/** Владелец: вошёл, есть роль owner и профиль партнёра. */
export async function requireOwner(): Promise<OwnerContext | null> {
  const session = await currentSession();
  if (!session || !session.roles.includes("owner")) return null;
  const partner = await prisma.partnerProfile.findUnique({ where: { userId: session.userId }, select: { status: true } });
  if (!partner || partner.status === "blocked") return null;
  return { session, partnerStatus: partner.status };
}

/** Баня владельца или null. Чужая баня неотличима от несуществующей. */
export async function ownedBath(ownerId: string, bathId: string): Promise<Bath | null> {
  if (!/^[0-9a-f-]{36}$/i.test(bathId)) return null;
  return prisma.bath.findFirst({ where: { id: bathId, ownerId } });
}

const toRub = (k: number | null | undefined) => (k === null || k === undefined ? null : Math.round(k / 100));

export interface DeliveryTariffRub {
  baseFee: number;
  freeKm: number;
  pricePerKm: number;
  nightSurcharge: number;
}

export interface BathView {
  id: string;
  status: string;
  moderationNote: string | null;
  title: string;
  type: string;
  description: string;
  prices: { day1: number | null; day2: number | null; day3plus: number | null };
  hourly: { minHours: number; packagePrice: number; extraHourPrice: number; reducedHourPrice: number | null } | null;
  year: number | null;
  capacity: number | null;
  sizeText: string;
  material: string;
  weightKg: number | null;
  heatMinutes: number | null;
  manufacturer: string;
  checklist: Checklist;
  kit: KitEntry[];
  deposit: number | null;
  cleaningFee: number | null;
  rules: string;
  delivery: {
    selfPickup: boolean;
    baseAddress: string;
    lat: number | null;
    lng: number | null;
    radiusKm: number | null;
    tariff: DeliveryTariffRub;
    windows: DeliveryWindow[];
  };
  photos: { id: string; url: string }[];
  video: { id: string; url: string } | null;
  videoChapters: string[];
  reviewGift: string | null;
  missing: Missing[];
}

export async function basePoint(bathId: string): Promise<{ lat: number; lng: number } | null> {
  const rows = await prisma.$queryRaw<{ lat: number; lng: number }[]>`
    SELECT ST_Y(base_point::geometry) AS lat, ST_X(base_point::geometry) AS lng
    FROM baths WHERE id = ${bathId}::uuid AND base_point IS NOT NULL`;
  return rows[0] ?? null;
}

/** Точка стоянки и зона доставки (круг заданного радиуса) — в PostGIS. */
export async function setDeliveryGeo(bathId: string, point: { lat: number; lng: number } | null, radiusKm: number | null) {
  if (!point || !radiusKm) {
    await prisma.$executeRaw`UPDATE baths SET base_point = NULL, delivery_zone = NULL WHERE id = ${bathId}::uuid`;
    return;
  }
  await prisma.$executeRaw`
    UPDATE baths SET
      base_point = ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)::geography,
      delivery_zone = ST_Multi(ST_Buffer(ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)::geography, ${radiusKm * 1000})::geometry)::geography
    WHERE id = ${bathId}::uuid`;
}

export function draftOf(b: Bath, photos: number, hasBasePoint: boolean): BathDraft {
  const windows = sanitizeWindows(b.deliveryWindows);
  return {
    title: b.title,
    type: b.type,
    year: b.year,
    capacity: b.capacity,
    prices: b.priceDay1 !== null ? { day1: b.priceDay1, day2: b.priceDay2 ?? b.priceDay1, day3plus: b.priceDay3plus ?? b.priceDay2 ?? b.priceDay1 } : null,
    hourly: (b.hourly as unknown as HourlyPricing | null) ?? null,
    photos,
    deposit: b.deposit,
    cleaningFee: b.cleaningFee,
    selfPickup: b.selfPickup,
    hasBasePoint,
    zoneRadiusKm: b.zoneRadiusKm,
    deliveryWindows: windows.length,
  };
}

export async function photosOf(bathId: string) {
  return prisma.mediaFile.findMany({
    where: { bathId, kind: "bath_photo", status: "ready" },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });
}

export async function bathView(b: Bath): Promise<BathView> {
  const [photos, point, video] = await Promise.all([
    photosOf(b.id),
    basePoint(b.id),
    prisma.mediaFile.findFirst({ where: { bathId: b.id, kind: "bath_video", status: "ready" }, orderBy: { createdAt: "desc" }, select: { id: true } }),
  ]);
  const hourly = (b.hourly as unknown as HourlyPricing | null) ?? null;
  const t = (b.deliveryTariff ?? {}) as unknown as Partial<{ baseFee: number; freeKm: number; pricePerKm: number; nightSurcharge: number }>;
  return {
    id: b.id,
    status: b.status,
    moderationNote: b.moderationNote,
    title: b.title,
    type: b.type,
    description: b.description ?? "",
    prices: { day1: toRub(b.priceDay1), day2: toRub(b.priceDay2), day3plus: toRub(b.priceDay3plus) },
    hourly: hourly
      ? {
          minHours: hourly.minHours,
          packagePrice: toRub(hourly.packagePrice) ?? 0,
          extraHourPrice: toRub(hourly.extraHourPrice) ?? 0,
          reducedHourPrice: toRub(hourly.reducedHourPrice),
        }
      : null,
    year: b.year,
    capacity: b.capacity,
    sizeText: b.sizeText ?? "",
    material: b.material ?? "",
    weightKg: b.weightKg,
    heatMinutes: b.heatMinutes,
    manufacturer: b.manufacturer ?? "",
    checklist: sanitizeChecklist(b.checklist),
    kit: sanitizeKit(b.kit),
    deposit: toRub(b.deposit),
    cleaningFee: toRub(b.cleaningFee),
    rules: b.rules ?? "",
    delivery: {
      selfPickup: b.selfPickup,
      baseAddress: b.baseAddress ?? "",
      lat: point?.lat ?? null,
      lng: point?.lng ?? null,
      radiusKm: b.zoneRadiusKm,
      tariff: {
        baseFee: toRub(t.baseFee) ?? 0,
        freeKm: t.freeKm ?? 0,
        pricePerKm: toRub(t.pricePerKm) ?? 0,
        nightSurcharge: toRub(t.nightSurcharge) ?? 0,
      },
      windows: sanitizeWindows(b.deliveryWindows),
    },
    photos: photos.map((p) => ({ id: p.id, url: `/api/media/${p.id}` })),
    video: video ? { id: video.id, url: `/api/media/${video.id}` } : null,
    reviewGift: b.reviewGift,
    videoChapters: b.videoChapters,
    missing: missingForSubmit(draftOf(b, photos.length, point !== null)),
  };
}

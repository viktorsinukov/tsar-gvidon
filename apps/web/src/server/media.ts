import "server-only";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { prisma, type MediaKind } from "@gvidon/db";
import { MAX_PHOTOS, MEDIA_LIMITS, sniffImage, sniffVideo, type Permission } from "@gvidon/shared";
import { putObject } from "./storage";

export type UploadError = "too_large" | "unsupported_type" | "broken_image" | "rate_limited" | "forbidden";

/**
 * Перекодирование изображения: поворот по EXIF, уменьшение до 2560 px, WebP.
 * Все метаданные (GPS-координаты, модель телефона и т. п.) удаляются,
 * а встроенные в файл «сюрпризы» не переживают перекодирование.
 */
export async function processImage(input: Buffer): Promise<{ data: Buffer; width: number; height: number } | UploadError> {
  if (input.length > MEDIA_LIMITS.imageMaxBytes) return "too_large";
  if (!sniffImage(input.subarray(0, 16))) return "unsupported_type";
  try {
    const { data, info } = await sharp(input, { limitInputPixels: MEDIA_LIMITS.imageMaxPixels, failOn: "error" })
      .rotate()
      .resize({ width: MEDIA_LIMITS.imageMaxSide, height: MEDIA_LIMITS.imageMaxSide, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    return "broken_image";
  }
}

/** Может ли пользователь загрузить файл этого вида (и к этой бане). */
const MAX_ACT_PHOTOS = 12;

/** Типы документов водителя и машины (ТЗ 7). */
export const DRIVER_DOC_TYPES = ["license_front", "license_back", "selfie_license", "self_employed"] as const;
export const VEHICLE_DOC_TYPES = ["photo_front", "photo_back", "photo_left", "photo_right", "photo_towbar", "photo_socket", "sts_front", "sts_back", "osago"] as const;
const MAX_DOCS_PER_TYPE = 3;

export interface DocTarget {
  vehicleId: string | null;
  docType: string | null;
}

async function canUpload(userId: string, kind: MediaKind, bathId: string | null, actId: string | null, doc: DocTarget = { vehicleId: null, docType: null }): Promise<boolean> {
  if (kind !== "document" && (doc.vehicleId || doc.docType)) return false;
  if (kind === "document" && doc.docType) {
    if (bathId || actId) return false;
    if (doc.vehicleId) {
      if (!(VEHICLE_DOC_TYPES as readonly string[]).includes(doc.docType)) return false;
      const v = await prisma.vehicle.findFirst({ where: { id: doc.vehicleId, driverId: userId }, select: { id: true } });
      if (!v) return false;
    } else {
      if (!(DRIVER_DOC_TYPES as readonly string[]).includes(doc.docType)) return false;
      const p = await prisma.driverProfile.findUnique({ where: { userId }, select: { status: true } });
      if (!p || p.status === "blocked") return false;
    }
    const n = await prisma.mediaFile.count({ where: { ownerUserId: userId, kind: "document", vehicleId: doc.vehicleId, docType: doc.docType, status: "ready" } });
    return n < MAX_DOCS_PER_TYPE;
  }
  if (kind === "document" && doc.vehicleId) return false;
  if (kind === "act_photo") {
    // Фото к акту — только автор, только пока акт не подписан.
    if (!actId || bathId) return false;
    const act = await prisma.act.findFirst({ where: { id: actId, authorId: userId, status: "draft" }, select: { id: true } });
    if (!act) return false;
    return (await prisma.mediaFile.count({ where: { actId, status: "ready" } })) < MAX_ACT_PHOTOS;
  }
  if (actId) return false;
  if (kind === "avatar" || kind === "document") return bathId === null;
  if (kind === "bath_photo") {
    if (!bathId) return false;
    const bath = await prisma.bath.findFirst({ where: { id: bathId, ownerId: userId, status: { not: "hidden" } }, select: { id: true } });
    if (!bath) return false;
    const count = await prisma.mediaFile.count({ where: { bathId, kind: "bath_photo", status: "ready" } });
    return count < MAX_PHOTOS;
  }
  return false; // видео и фото актов — на следующих этапах
}

export async function uploadImage(
  userId: string,
  kind: MediaKind,
  bathId: string | null,
  file: Buffer,
  actId: string | null = null,
  doc: DocTarget = { vehicleId: null, docType: null },
): Promise<{ id: string; width: number; height: number } | UploadError> {
  if (!(await canUpload(userId, kind, bathId, actId, doc))) return "forbidden";
  const hourAgo = new Date(Date.now() - 3_600_000);
  const recent = await prisma.mediaFile.count({ where: { ownerUserId: userId, createdAt: { gt: hourAgo } } });
  if (recent >= MEDIA_LIMITS.uploadsPerHour) return "rate_limited";

  const processed = await processImage(file);
  if (typeof processed === "string") return processed;

  const id = randomUUID();
  const sha256 = createHash("sha256").update(processed.data).digest("hex");
  // Ключ не содержит имени файла от пользователя.
  const storageKey = `${kind}/${userId}/${id}.webp`;
  await putObject(storageKey, processed.data, "image/webp", sha256);
  await prisma.mediaFile.create({
    data: {
      id,
      ownerUserId: userId,
      bathId,
      actId,
      vehicleId: doc.vehicleId,
      docType: doc.docType,
      kind,
      storageKey,
      mime: "image/webp",
      bytes: processed.data.length,
      sha256,
      width: processed.width,
      height: processed.height,
    },
  });
  return { id, width: processed.width, height: processed.height };
}

/** Какое право нужно сотруднику, чтобы открыть файл чужого пользователя (минимизация, 152-ФЗ ст. 5). */
export const STAFF_FILE_PERMISSION: Record<MediaKind, Permission> = {
  document: "moderation.pii", // паспорт, СТС, права — только модерация
  act_photo: "disputes.view", // фото акта — разбор споров
  bath_photo: "moderation.view", // черновики объявлений
  bath_video: "moderation.view",
  avatar: "moderation.view",
};

/**
 * Кто может видеть файл: владелец; сотрудник — только с правом на этот вид файла;
 * все — только фото опубликованной бани. Возвращает, через что получен доступ: просмотры сотрудниками пишутся в журнал.
 */
export async function canView(
  media: { ownerUserId: string; kind: MediaKind; bathId: string | null; actId?: string | null },
  viewer: { userId: string | null; staffPerms: ReadonlySet<Permission> | null },
): Promise<false | "self" | "party" | "public" | "staff"> {
  if (viewer.userId && viewer.userId === media.ownerUserId) return "self";
  const viaStaff = viewer.staffPerms?.has(STAFF_FILE_PERMISSION[media.kind]) ? ("staff" as const) : false;
  if (media.kind === "act_photo" && media.actId && viewer.userId) {
    // Фото акта видят обе стороны заказа и назначенный водитель.
    const act = await prisma.act.findUnique({ where: { id: media.actId }, select: { order: { select: { clientId: true, bath: { select: { ownerId: true } }, trips: { where: { status: { in: ["assigned", "done"] } }, select: { driverId: true } } } } } });
    if (act !== null && (act.order.clientId === viewer.userId || act.order.bath.ownerId === viewer.userId || act.order.trips.some((t) => t.driverId === viewer.userId))) return "party";
  }
  if ((media.kind === "bath_photo" || media.kind === "bath_video") && media.bathId) {
    const bath = await prisma.bath.findUnique({ where: { id: media.bathId }, select: { status: true } });
    if (bath?.status === "published") return "public";
  }
  return viaStaff;
}

/** Видеоинструкция к бане (прототип 6.4): MP4/MOV до 100 МБ, одна на баню — новая заменяет старую. */
export const VIDEO_MAX_BYTES = 100 * 1024 * 1024;

export async function uploadVideo(userId: string, bathId: string, file: Buffer): Promise<{ id: string } | UploadError> {
  const bath = await prisma.bath.findFirst({ where: { id: bathId, ownerId: userId, status: { not: "hidden" } }, select: { id: true } });
  if (!bath) return "forbidden";
  if (file.length > VIDEO_MAX_BYTES) return "too_large";
  const mime = sniffVideo(file.subarray(0, 16));
  if (!mime) return "unsupported_type";
  const hourAgo = new Date(Date.now() - 3_600_000);
  if ((await prisma.mediaFile.count({ where: { ownerUserId: userId, createdAt: { gt: hourAgo } } })) >= MEDIA_LIMITS.uploadsPerHour) return "rate_limited";
  const id = randomUUID();
  const sha256 = createHash("sha256").update(file).digest("hex");
  const storageKey = `bath_video/${userId}/${id}.${mime === "video/mp4" ? "mp4" : "mov"}`;
  await putObject(storageKey, file, mime, sha256);
  await prisma.$transaction([
    prisma.mediaFile.updateMany({ where: { bathId, kind: "bath_video", status: "ready" }, data: { status: "deleted" } }),
    prisma.mediaFile.create({ data: { id, ownerUserId: userId, bathId, kind: "bath_video", storageKey, mime, bytes: file.length, sha256 } }),
  ]);
  return { id };
}

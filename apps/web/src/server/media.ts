import "server-only";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { prisma, type MediaKind } from "@gvidon/db";
import { MAX_PHOTOS, MEDIA_LIMITS, sniffImage } from "@gvidon/shared";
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
async function canUpload(userId: string, kind: MediaKind, bathId: string | null): Promise<boolean> {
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
): Promise<{ id: string; width: number; height: number } | UploadError> {
  if (!(await canUpload(userId, kind, bathId))) return "forbidden";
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

/**
 * Кто может видеть файл: владелец; сотрудник с действующим 2FA;
 * все — только фото опубликованной бани.
 */
export async function canView(media: { ownerUserId: string; kind: MediaKind; bathId: string | null }, viewer: { userId: string | null; staff: boolean }): Promise<boolean> {
  if (viewer.userId && viewer.userId === media.ownerUserId) return true;
  if (viewer.staff) return true;
  if (media.kind === "bath_photo" && media.bathId) {
    const bath = await prisma.bath.findUnique({ where: { id: media.bathId }, select: { status: true } });
    return bath?.status === "published";
  }
  return false;
}

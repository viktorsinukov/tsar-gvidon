/**
 * Определение типа файла по содержимому, а не по имени или заголовку от клиента:
 * переименованный .exe или HTML с расширением .jpg будет отклонён.
 */
export type ImageType = "image/jpeg" | "image/png" | "image/webp";

export function sniffImage(head: Uint8Array): ImageType | null {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image/jpeg";
  if (
    head.length >= 8 &&
    head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 &&
    head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a
  ) return "image/png";
  if (
    head.length >= 12 &&
    head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 &&
    head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50
  ) return "image/webp";
  return null;
}

export const MEDIA_LIMITS = {
  imageMaxBytes: 10 * 1024 * 1024,
  imageMaxPixels: 50_000_000,
  imageMaxSide: 2560,
  uploadsPerHour: 100,
} as const;

/** Видеоинструкция бани: MP4 или MOV (QuickTime) — по сигнатуре «ftyp» в начале файла. */
export function sniffVideo(head: Uint8Array): "video/mp4" | "video/quicktime" | null {
  if (head.length < 12) return null;
  if (head[4] !== 0x66 || head[5] !== 0x74 || head[6] !== 0x79 || head[7] !== 0x70) return null;
  const brand = String.fromCharCode(head[8] ?? 0, head[9] ?? 0, head[10] ?? 0, head[11] ?? 0);
  return brand === "qt  " ? "video/quicktime" : "video/mp4";
}

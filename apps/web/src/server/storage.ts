import "server-only";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "./env";

/**
 * Закрытое объектное хранилище (Yandex Object Storage; в разработке и CI — MinIO).
 * Бакет приватный: файлы отдаются только через наш сервер после проверки прав.
 */
let client: S3Client | undefined;

function s3(): S3Client {
  if (!client) {
    const e = env();
    client = new S3Client({
      endpoint: e.S3_ENDPOINT,
      region: e.S3_REGION,
      forcePathStyle: e.S3_FORCE_PATH_STYLE === "1",
      credentials: { accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY },
      // Совместимость с Yandex Object Storage: контрольные суммы только там, где их требует API.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }
  return client;
}

export async function putObject(key: string, body: Buffer, contentType: string, sha256Hex: string): Promise<void> {
  await s3().send(
    new PutObjectCommand({
      Bucket: env().S3_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
      ContentLength: body.length,
      CacheControl: "private, no-transform",
      Metadata: { sha256: sha256Hex },
    }),
  );
}

export async function getObjectStream(key: string): Promise<ReadableStream | null> {
  try {
    const res = await s3().send(new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: key }));
    return res.Body ? (res.Body.transformToWebStream() as ReadableStream) : null;
  } catch (e) {
    if (e instanceof Error && (e.name === "NoSuchKey" || e.name === "NotFound")) return null;
    throw e;
  }
}

/** Удалить объект навсегда (удалённые файлы, сроки хранения, удаление аккаунта). Отсутствие объекта — не ошибка. */
export async function deleteObject(key: string): Promise<void> {
  await s3().send(new DeleteObjectCommand({ Bucket: env().S3_BUCKET, Key: key }));
}

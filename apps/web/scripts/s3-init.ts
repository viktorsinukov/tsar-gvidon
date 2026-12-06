/**
 * Создаёт приватный бакет в локальном S3 (SeaweedFS) (разработка и CI).
 * В Яндекс Облаке бакет создаётся инфраструктурой, а не этим скриптом.
 */
import { CreateBucketCommand, HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";

const { S3_ENDPOINT, S3_REGION = "ru-central1", S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
if (!S3_ENDPOINT || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
  console.error("Нужны S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY");
  process.exit(2);
}
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(S3_ENDPOINT)) {
  console.error("Скрипт только для локального хранилища");
  process.exit(2);
}

const s3 = new S3Client({
  endpoint: S3_ENDPOINT,
  region: S3_REGION,
  forcePathStyle: true,
  credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
});

for (let attempt = 1; attempt <= 30; attempt++) {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: S3_BUCKET }));
    console.log(`Бакет ${S3_BUCKET} уже есть`);
    process.exit(0);
  } catch (e) {
    const name = e instanceof Error ? e.name : "";
    if (name === "NotFound" || name === "NoSuchBucket") {
      await s3.send(new CreateBucketCommand({ Bucket: S3_BUCKET }));
      console.log(`Бакет ${S3_BUCKET} создан`);
      process.exit(0);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
console.error("Хранилище не отвечает");
process.exit(1);

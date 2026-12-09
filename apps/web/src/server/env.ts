import "server-only";
import { z } from "zod";

/**
 * Переменные окружения проверяются при старте. В боевом режиме сервер
 * не запустится со слабыми секретами или с тестовой отправкой SMS.
 */
const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.string().min(1),
    APP_ORIGIN: z.string().url().optional(),
    // Адрес отдельного приложения CRM (apps/crm). Пусто — пункт «CRM» в админке не показывается.
    CRM_ORIGIN: z.string().url().optional(),
    OTP_PEPPER: z.string().min(32, "OTP_PEPPER: минимум 32 символа"),
    SESSION_SECRET: z.string().min(32, "SESSION_SECRET: минимум 32 символа"),
    SMS_PROVIDER: z.enum(["console", "file", "smsaero", "smsru"]).default("console"),
    // SMS-шлюз: SMS Aero — логин (e-mail кабинета) + API-ключ + подпись; SMS.ru — api_id (+ подпись, если согласована)
    SMS_LOGIN: z.string().default(""),
    SMS_API_KEY: z.string().default(""),
    SMS_SENDER: z.string().default(""),
    SMS_FILE_PATH: z.string().default("/tmp/gvidon-sms.log"),
    // Почта (открытки сертификатов): off — не отправляется, file — тесты и демо
    EMAIL_PROVIDER: z.enum(["off", "file"]).default("off"),
    EMAIL_FILE_PATH: z.string().default("/tmp/gvidon-email.log"),
    TRUST_PROXY: z.enum(["0", "1"]).default("0"),
    E2E: z.enum(["0", "1"]).default("0"),
    // Демо-показ (GitHub Codespaces или localhost): SMS не уходят, коды видны на странице /demo. На боевом домене запрещён.
    DEMO_MODE: z.enum(["0", "1"]).default("0"),
    // Ключи шифрования полей: "1:<base64 32 байта>[,2:<...>]". Сгенерировать: openssl rand -base64 32
    DATA_ENCRYPTION_KEYS: z.string().min(46, "DATA_ENCRYPTION_KEYS: нужен хотя бы один ключ"),
    // Сети, из которых открыта админка (CIDR через запятую). Пусто — открыта отовсюду (только разработка).
    ADMIN_ALLOWED_IPS: z.string().default(""),
    // Объектное хранилище (Yandex Object Storage / MinIO)
    S3_ENDPOINT: z.string().url(),
    S3_REGION: z.string().default("ru-central1"),
    S3_BUCKET: z.string().min(3),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    S3_FORCE_PATH_STYLE: z.enum(["0", "1"]).default("0"),
    // Оплата: test — деньги не двигаются (по умолчанию); sandbox — путь ЮKassa со страницей оплаты на нашем сайте;
    // yookassa — ЮKassa API v3 (тестовый магазин: секретный ключ test_…, боевой: live_…)
    PAYMENT_PROVIDER: z.enum(["test", "sandbox", "yookassa"]).default("test"),
    YOOKASSA_SHOP_ID: z.string().default(""),
    YOOKASSA_SECRET_KEY: z.string().default(""),
    YOOKASSA_API_URL: z.string().url().default("https://api.yookassa.ru/v3"),
    // Реквизиты платформы для платёжных поручений партнёрам (файл «1С: Клиент-банк» в админке)
    PAYER_NAME: z.string().default(""),
    PAYER_INN: z.string().default(""),
    PAYER_KPP: z.string().default(""),
    PAYER_ACCOUNT: z.string().default(""),
    PAYER_BIK: z.string().default(""),
    PAYER_BANK: z.string().default(""),
    PAYER_CORR: z.string().default(""),
    // Telegram-бот для владельцев: off — выключен; file — автотесты; api — боевой (нужны токен, имя и секрет вебхука).
    TELEGRAM_PROVIDER: z.enum(["off", "file", "api"]).default("off"),
    TELEGRAM_BOT_TOKEN: z.string().default(""),
    TELEGRAM_BOT_USERNAME: z.string().default(""),
    TELEGRAM_WEBHOOK_SECRET: z.string().default(""),
    TELEGRAM_FILE_PATH: z.string().default("/tmp/gvidon-telegram.log"),
    // Служебный чат команды в Telegram для оповещений о сбоях (id группы, например -1001234567890); пусто — не шлём
    OPS_ALERT_CHAT_ID: z.string().default(""),
    // Пуш-уведомления в браузере (Web Push, VAPID): off | file (автотесты) | api. Ключи: pnpm --filter @gvidon/web vapid-keys
    WEBPUSH_PROVIDER: z.enum(["off", "file", "api"]).default("off"),
    WEBPUSH_PUBLIC_KEY: z.string().default(""),
    WEBPUSH_PRIVATE_KEY: z.string().default(""),
    WEBPUSH_SUBJECT: z.string().default(""),
    WEBPUSH_FILE_PATH: z.string().default("/tmp/gvidon-push.log"),
  })
  .superRefine((env, ctx) => {
    if (env.TELEGRAM_PROVIDER !== "off") {
      if (!/^\w{5,32}$/.test(env.TELEGRAM_BOT_USERNAME)) ctx.addIssue({ code: "custom", message: "TELEGRAM_BOT_USERNAME обязателен, если бот включён" });
      if (env.TELEGRAM_WEBHOOK_SECRET.length < 32) ctx.addIssue({ code: "custom", message: "TELEGRAM_WEBHOOK_SECRET: минимум 32 символа" });
      if (env.TELEGRAM_PROVIDER === "api" && !/^\d+:[\w-]{30,}$/.test(env.TELEGRAM_BOT_TOKEN)) ctx.addIssue({ code: "custom", message: "TELEGRAM_BOT_TOKEN не похож на токен бота" });
    }
    if (env.PAYMENT_PROVIDER === "yookassa") {
      if (!/^\d{4,10}$/.test(env.YOOKASSA_SHOP_ID)) ctx.addIssue({ code: "custom", message: "YOOKASSA_SHOP_ID: числовой идентификатор магазина" });
      if (!/^(test|live)_[\w-]{20,}$/.test(env.YOOKASSA_SECRET_KEY)) ctx.addIssue({ code: "custom", message: "YOOKASSA_SECRET_KEY: секретный ключ test_… или live_…" });
      if (env.YOOKASSA_SECRET_KEY.startsWith("live_") && env.DEMO_MODE === "1") ctx.addIssue({ code: "custom", message: "Боевой ключ ЮKassa в демо-режиме запрещён" });
    }
    if (env.SMS_PROVIDER === "smsaero") {
      if (!/^\S+@\S+$/.test(env.SMS_LOGIN)) ctx.addIssue({ code: "custom", message: "SMS_LOGIN: e-mail кабинета SMS Aero" });
      if (env.SMS_API_KEY.length < 16) ctx.addIssue({ code: "custom", message: "SMS_API_KEY: ключ API SMS Aero" });
      if (!/^[\w .-]{2,11}$/.test(env.SMS_SENDER)) ctx.addIssue({ code: "custom", message: "SMS_SENDER: подпись отправителя (до 11 символов)" });
    }
    if (env.SMS_PROVIDER === "smsru" && env.SMS_API_KEY.length < 16) ctx.addIssue({ code: "custom", message: "SMS_API_KEY: api_id SMS.ru" });
    if (env.WEBPUSH_PROVIDER !== "off") {
      if (!/^[A-Za-z0-9_-]{86,88}$/.test(env.WEBPUSH_PUBLIC_KEY) || !/^[A-Za-z0-9_-]{42,44}$/.test(env.WEBPUSH_PRIVATE_KEY)) ctx.addIssue({ code: "custom", message: "WEBPUSH_PUBLIC_KEY / WEBPUSH_PRIVATE_KEY: нужны ключи VAPID (base64url)" });
      if (!/^(mailto:|https:\/\/)/.test(env.WEBPUSH_SUBJECT)) ctx.addIssue({ code: "custom", message: "WEBPUSH_SUBJECT: mailto: или https://" });
    }
    if (env.DEMO_MODE === "1") {
      const host = (() => {
        try {
          return new URL(env.APP_ORIGIN ?? "").hostname;
        } catch {
          return "";
        }
      })();
      if (!/(^localhost$|^127\.0\.0\.1$|\.app\.github\.dev$)/.test(host)) ctx.addIssue({ code: "custom", message: "DEMO_MODE разрешён только для localhost и GitHub Codespaces" });
      if (env.SMS_PROVIDER !== "file") ctx.addIssue({ code: "custom", message: "DEMO_MODE работает только с SMS_PROVIDER=file" });
    }
    // Тестовая сборка в CI запускается в production-режиме с E2E=1 и тестовым SMS.
    if (env.NODE_ENV === "production" && env.E2E !== "1" && env.DEMO_MODE !== "1") {
      if (env.SMS_PROVIDER === "console" || env.SMS_PROVIDER === "file") {
        ctx.addIssue({ code: "custom", message: "В боевом режиме нужен настоящий SMS-провайдер" });
      }
      if (!env.APP_ORIGIN?.startsWith("https://")) {
        ctx.addIssue({ code: "custom", message: "APP_ORIGIN должен быть https:// в боевом режиме" });
      }
      if (!env.ADMIN_ALLOWED_IPS.trim()) {
        ctx.addIssue({ code: "custom", message: "ADMIN_ALLOWED_IPS обязателен в боевом режиме" });
      }
      if (!env.S3_ENDPOINT.startsWith("https://")) {
        ctx.addIssue({ code: "custom", message: "S3_ENDPOINT должен быть https:// в боевом режиме" });
      }
    }
  });

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      // Имена переменных без значений — значения секретов в логи не попадают.
      const problems = parsed.error.issues.map((i) => `${i.path.join(".") || "env"}: ${i.message}`).join("; ");
      throw new Error(`Invalid environment: ${problems}`);
    }
    cached = parsed.data;
  }
  return cached;
}

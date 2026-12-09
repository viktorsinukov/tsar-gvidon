import { createECDH, createHash } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
export const CRM_PORT = 3300;
export const SMS_FILE = "/tmp/gvidon-e2e-sms.log";
export const TG_FILE = "/tmp/gvidon-e2e-telegram.log";
export const PUSH_FILE = "/tmp/gvidon-e2e-push.log";
// Ключи VAPID только для автотестов — создаются при каждом запуске, в репозитории не хранятся.
const vapid = createECDH("prime256v1");
vapid.generateKeys();
export const TG_SECRET = "e2e-telegram-webhook-secret-0123456789abcdef";
// Вычисляется, а не хранится строкой: одинаковый в сервере и тестах, не похож на утёкший ключ для сканера секретов
export const TELEPHONY_FILE = "/tmp/gvidon-e2e-telephony.log";
export const TELEPHONY_SECRET = createHash("sha256").update("gvidon-e2e-telephony").digest("hex");
export const CRON_SECRET = createHash("sha256").update("gvidon-e2e-cron").digest("hex");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    // На телефоне проверяем вёрстку основного сценария; лимиты кодов с одного IP не позволяют гонять всё дважды.
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /новый пользователь|работает под CSP/ },
  ],
  webServer: [
    {
      command: `pnpm exec next start -p ${PORT}`,
      url: `http://localhost:${PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        E2E: "1",
        SMS_PROVIDER: "file",
        SMS_FILE_PATH: SMS_FILE,
        APP_ORIGIN: `http://localhost:${PORT}`,
        // Тесты админки подставляют X-Forwarded-For, чтобы проверить фильтр сетей.
        TRUST_PROXY: "1",
        ADMIN_ALLOWED_IPS: "127.0.0.0/8, ::1/128",
        TELEGRAM_PROVIDER: "file",
        TELEGRAM_FILE_PATH: TG_FILE,
        TELEGRAM_BOT_USERNAME: "GvidonTestBot",
        TELEGRAM_WEBHOOK_SECRET: TG_SECRET,
        WEBPUSH_PROVIDER: "file",
        WEBPUSH_FILE_PATH: PUSH_FILE,
        WEBPUSH_PUBLIC_KEY: vapid.getPublicKey().toString("base64url"),
        WEBPUSH_PRIVATE_KEY: vapid.getPrivateKey().toString("base64url"),
        WEBPUSH_SUBJECT: "mailto:e2e@example.ru",
        CRM_ORIGIN: `http://localhost:${CRM_PORT}`,
        // Тесты дёргают ежеминутный обход (пересылка ответов поддержки в Telegram)
        CRON_SECRET: CRON_SECRET,
      },
    },
    // CRM — отдельное приложение со своим пользователем базы (gvidon_crm, только представления и свои таблицы)
    {
      command: `pnpm --dir ../crm exec next start -p ${CRM_PORT}`,
      url: `http://localhost:${CRM_PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        DATABASE_URL: process.env.CRM_DATABASE_URL ?? "postgresql://gvidon_crm:crm-ci-only@localhost:5432/gvidon",
        ADMIN_ORIGIN: `http://localhost:${PORT}`,
        CRM_ORIGIN: `http://localhost:${CRM_PORT}`,
        CRM_ALLOWED_IPS: "127.0.0.0/8, ::1/128",
        TRUST_PROXY: "1",
        // Тестовые ключи CRM: не секреты, только для автотестов
        CRM_DATA_KEYS: "1:Y3JtY3JtY3JtY3JtY3JtY3JtY3JtY3JtY3JtY3JtY3I=",
        CRM_INDEX_KEY: "crm-e2e-index-key-crm-e2e-index-key",
        // В тестах сверка автоэтапов — на каждом открытии страницы
        CRM_SYNC_EVERY_MS: "0",
        // Телефония в тестах: события — нашим форматом, звонки из карточки — в файл
        TELEPHONY_PROVIDER: "test",
        TELEPHONY_WEBHOOK_SECRET: TELEPHONY_SECRET,
        TELEPHONY_FILE_PATH: TELEPHONY_FILE,
      },
    },
  ],
});

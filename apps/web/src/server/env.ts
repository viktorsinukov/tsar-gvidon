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
    OTP_PEPPER: z.string().min(32, "OTP_PEPPER: минимум 32 символа"),
    SESSION_SECRET: z.string().min(32, "SESSION_SECRET: минимум 32 символа"),
    SMS_PROVIDER: z.enum(["console", "file", "smsaero"]).default("console"),
    SMS_FILE_PATH: z.string().default("/tmp/gvidon-sms.log"),
    TRUST_PROXY: z.enum(["0", "1"]).default("0"),
    E2E: z.enum(["0", "1"]).default("0"),
  })
  .superRefine((env, ctx) => {
    // Тестовая сборка в CI запускается в production-режиме с E2E=1 и тестовым SMS.
    if (env.NODE_ENV === "production" && env.E2E !== "1") {
      if (env.SMS_PROVIDER === "console" || env.SMS_PROVIDER === "file") {
        ctx.addIssue({ code: "custom", message: "В боевом режиме нужен настоящий SMS-провайдер" });
      }
      if (!env.APP_ORIGIN?.startsWith("https://")) {
        ctx.addIssue({ code: "custom", message: "APP_ORIGIN должен быть https:// в боевом режиме" });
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

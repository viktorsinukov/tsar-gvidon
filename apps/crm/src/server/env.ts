import "server-only";
import { z } from "zod";

/** Переменные CRM. Своя строка подключения к базе — пользователь gvidon_crm с минимальными правами. */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET: минимум 32 символа"),
  // Адрес админки сайта: вход в CRM — только оттуда (там SMS и 2FA)
  ADMIN_ORIGIN: z.string().url(),
  CRM_ORIGIN: z.string().url().optional(),
  // Сети сотрудников (CIDR через запятую). Пусто — открыто отовсюду, только для разработки
  CRM_ALLOWED_IPS: z.string().default(""),
  TRUST_PROXY: z.enum(["0", "1"]).default("0"),
  // Шифрование телефонов и почты контактов: свой ключ CRM ("1:<base64 32 байта>"), сайт его не знает
  CRM_DATA_KEYS: z.string().min(46, "CRM_DATA_KEYS: нужен хотя бы один ключ"),
  // Ключ HMAC для поиска совпадений по телефону (не меняется при ротации ключей шифрования)
  CRM_INDEX_KEY: z.string().min(32, "CRM_INDEX_KEY: минимум 32 символа"),
  // Телефония: off — выключена; test — звонки пишутся в файл (тесты, демо); generic — события по нашему формату JSON
  // от АТС или посредника, звонок из карточки — POST на TELEPHONY_ORIGINATE_URL. Адаптеры Манго/Zadarma/UIS — после выбора оператора
  TELEPHONY_PROVIDER: z.enum(["off", "test", "generic"]).default("off"),
  TELEPHONY_WEBHOOK_SECRET: z.string().default(""),
  TELEPHONY_FILE_PATH: z.string().default("/tmp/gvidon-telephony.log"),
  TELEPHONY_ORIGINATE_URL: z.string().default(""),
});

let cached: z.infer<typeof schema> | null = null;
export function env() {
  if (cached) return cached;
  const e = schema.parse(process.env);
  if (e.NODE_ENV === "production" && !e.CRM_ALLOWED_IPS && process.env.CRM_ALLOW_ANY_IP !== "1") {
    throw new Error("CRM_ALLOWED_IPS обязателен в боевом режиме: CRM открыта только из сетей сотрудников");
  }
  cached = e;
  return e;
}

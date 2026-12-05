import "server-only";
import { appendFile } from "node:fs/promises";
import { env } from "./env";

/**
 * Адаптер SMS: провайдера можно сменить без переделки логики (ТЗ 2).
 * console — разработка (код в консоли сервера);
 * file    — автотесты (код дописывается в файл, который читает Playwright);
 * smsaero — боевой провайдер, подключается после заключения договора.
 */
export interface SmsSender {
  send(phone: string, text: string): Promise<void>;
}

const consoleSender: SmsSender = {
  async send(phone, text) {
    console.info(`[sms:dev] ${phone}: ${text}`);
  },
};

const fileSender: SmsSender = {
  async send(phone, text) {
    await appendFile(env().SMS_FILE_PATH, JSON.stringify({ phone, text, at: new Date().toISOString() }) + "\n", { mode: 0o600 });
  },
};

const notConfigured: SmsSender = {
  async send() {
    throw new Error("SMS provider is not configured yet");
  },
};

export function smsSender(): SmsSender {
  switch (env().SMS_PROVIDER) {
    case "console":
      return consoleSender;
    case "file":
      return fileSender;
    default:
      return notConfigured;
  }
}

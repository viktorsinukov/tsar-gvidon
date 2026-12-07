import "server-only";
import { appendFile } from "node:fs/promises";
import { env } from "./env";

/**
 * Адаптер почты: off — письма не отправляются (до договора с почтовым сервисом),
 * file — автотесты и демо (письмо дописывается в файл). Логика не зависит от провайдера.
 */
export interface EmailSender {
  send(to: string, subject: string, text: string): Promise<void>;
}

const off: EmailSender = {
  async send() {
    /* почтовый сервис ещё не подключён */
  },
};

const fileSender: EmailSender = {
  async send(to, subject, text) {
    await appendFile(env().EMAIL_FILE_PATH, JSON.stringify({ to, subject, text, at: new Date().toISOString() }) + "\n", { mode: 0o600 });
  },
};

export function emailSender(): EmailSender {
  return env().EMAIL_PROVIDER === "file" ? fileSender : off;
}

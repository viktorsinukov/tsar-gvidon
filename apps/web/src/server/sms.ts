import "server-only";
import { appendFile } from "node:fs/promises";
import { parseSmsAero, parseSmsRu, SMS_MAX_PARTS, smsAeroRequest, smsParts, smsRuRequest } from "@gvidon/shared";
import { env } from "./env";

/**
 * Адаптер SMS: провайдера можно сменить без переделки логики (ТЗ 2).
 * console — разработка (код в консоли сервера);
 * file    — автотесты и демо (код дописывается в файл, который читают Playwright и страница /demo);
 * smsaero — SMS Aero (API v2): логин, API-ключ и подпись — в секретах;
 * smsru   — SMS.ru: api_id и подпись — в секретах.
 * Номер и текст в журнал не пишутся — только код ошибки шлюза.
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

function guard(text: string) {
  if (smsParts(text) > SMS_MAX_PARTS) throw new Error(`sms text too long: ${smsParts(text)} parts`);
}

async function getJson(url: string, init: RequestInit): Promise<unknown> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  const body = await res.json().catch(() => null);
  if (!res.ok && body === null) throw new Error(`sms gateway http ${res.status}`);
  return body;
}

const smsAero: SmsSender = {
  async send(phone, text) {
    guard(text);
    const e = env();
    const r = smsAeroRequest(phone, text, e.SMS_SENDER);
    const body = await getJson(r.url, { method: r.method, headers: { Authorization: `Basic ${Buffer.from(`${e.SMS_LOGIN}:${e.SMS_API_KEY}`).toString("base64")}` } });
    const p = parseSmsAero(body);
    if (!p.ok) throw new Error(`smsaero: ${p.error}`);
  },
};

const smsRu: SmsSender = {
  async send(phone, text) {
    guard(text);
    const e = env();
    const r = smsRuRequest(phone, text, e.SMS_API_KEY, e.SMS_SENDER);
    const body = await getJson(r.url, { method: r.method, headers: { "Content-Type": r.contentType }, body: r.body });
    const p = parseSmsRu(body, phone);
    if (!p.ok) throw new Error(`sms.ru: ${p.error}`);
  },
};

export function smsSender(): SmsSender {
  switch (env().SMS_PROVIDER) {
    case "console":
      return consoleSender;
    case "file":
      return fileSender;
    case "smsaero":
      return smsAero;
    case "smsru":
      return smsRu;
  }
}

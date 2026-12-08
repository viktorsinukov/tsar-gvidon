/**
 * SMS-шлюзы: чистые правила без сети — номер, длина текста, тела запросов и разбор ответов.
 * Поддержаны SMS Aero (API v2) и SMS.ru. Отправка — на сервере (apps/web/src/server/sms.ts).
 */

/** +79001234567 → 79001234567. Только мобильные номера РФ — как в базе пользователей. */
export function smsNumber(phone: string): string {
  const d = phone.replace(/\D/g, "");
  const n = d.length === 11 && d.startsWith("8") ? `7${d.slice(1)}` : d;
  if (!/^79\d{9}$/.test(n)) throw new RangeError("not a Russian mobile number");
  return n;
}

const GSM = /^[\n\r -~£¥èéùìòÇØøÅå_ÆæßÉ¤¡ÄÖÑÜ§¿äöñüà€]*$/;

/** Сколько SMS-частей займёт текст (кириллица — UCS-2: 70 / 67 символов, латиница — 160 / 153). */
export function smsParts(text: string): number {
  const ucs = !GSM.test(text);
  const single = ucs ? 70 : 160;
  const multi = ucs ? 67 : 153;
  const len = [...text].length;
  return len <= single ? 1 : Math.ceil(len / multi);
}

/** Наши SMS — коды и короткие уведомления; длиннее 4 частей — ошибка в шаблоне, а не повод платить за 5 SMS. */
export const SMS_MAX_PARTS = 4;

export function smsAeroRequest(phone: string, text: string, sign: string) {
  const q = new URLSearchParams({ number: smsNumber(phone), text, sign });
  return { url: `https://gate.smsaero.ru/v2/sms/send?${q.toString()}`, method: "GET" as const };
}

export function parseSmsAero(body: unknown): { ok: true; id: string } | { ok: false; error: string } {
  const b = body as { success?: unknown; message?: unknown; data?: { id?: unknown } } | null;
  if (b && b.success === true) return { ok: true, id: String(b.data?.id ?? "") };
  return { ok: false, error: typeof b?.message === "string" ? b.message : "smsaero: unexpected response" };
}

export function smsRuRequest(phone: string, text: string, apiId: string, from: string) {
  const form = new URLSearchParams({ api_id: apiId, to: smsNumber(phone), msg: text, json: "1", ...(from ? { from } : {}) });
  return { url: "https://sms.ru/sms/send", method: "POST" as const, body: form.toString(), contentType: "application/x-www-form-urlencoded" };
}

export function parseSmsRu(body: unknown, phone: string): { ok: true; id: string } | { ok: false; error: string } {
  const b = body as { status?: unknown; status_text?: unknown; sms?: Record<string, { status?: unknown; sms_id?: unknown; status_text?: unknown }> } | null;
  if (!b || b.status !== "OK") return { ok: false, error: typeof b?.status_text === "string" ? b.status_text : "sms.ru: unexpected response" };
  const one = b.sms?.[smsNumber(phone)];
  if (!one || one.status !== "OK") return { ok: false, error: typeof one?.status_text === "string" ? one.status_text : "sms.ru: message rejected" };
  return { ok: true, id: String(one.sms_id ?? "") };
}

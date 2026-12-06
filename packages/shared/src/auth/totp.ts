/**
 * Второй фактор для сотрудников: одноразовые коды из приложения-аутентификатора
 * (Google Authenticator, Яндекс Ключ и т. п.), RFC 6238: HMAC-SHA1, 30 с, 6 цифр.
 * Только для сервера.
 *
 * verifyTotp возвращает номер шага, на котором код совпал. Сервер сохраняет его
 * и не принимает коды с шагом не новее сохранённого — подсмотренный код нельзя
 * использовать повторно.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const TOTP_PERIOD = 30;
export const TOTP_DIGITS = 6;

export function base32Encode(buf: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error("invalid base32");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** 160-битный секрет (рекомендация RFC 4226). */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function hotp(secret: Buffer, counter: bigint, digits = TOTP_DIGITS): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(counter);
  const mac = createHmac("sha1", secret).update(msg).digest();
  const offset = (mac[mac.length - 1] as number) & 0x0f;
  const bin = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return bin.toString().padStart(digits, "0");
}

export function totpStep(now: Date): bigint {
  return BigInt(Math.floor(now.getTime() / 1000 / TOTP_PERIOD));
}

export function totpAt(secretB32: string, now: Date, digits = TOTP_DIGITS): string {
  return hotp(base32Decode(secretB32), totpStep(now), digits);
}

/**
 * Проверка кода с допуском ±1 шаг (часы телефона могут спешить или отставать).
 * Возвращает совпавший шаг или null.
 */
export function verifyTotp(secretB32: string, code: string, now: Date, lastUsedStep: bigint | null = null): bigint | null {
  if (!/^\d{6}$/.test(code)) return null;
  const secret = base32Decode(secretB32);
  const current = totpStep(now);
  const given = Buffer.from(code);
  for (const delta of [0n, -1n, 1n]) {
    const step = current + delta;
    if (lastUsedStep !== null && step <= lastUsedStep) continue;
    const expected = Buffer.from(hotp(secret, step));
    if (timingSafeEqual(expected, given)) return step;
  }
  return null;
}

/** Ссылка для приложения-аутентификатора (QR-код строится из неё). */
export function otpauthUri(secretB32: string, account: string, issuer = "Царь Гвидон"): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({ secret: secretB32, issuer, algorithm: "SHA1", digits: String(TOTP_DIGITS), period: String(TOTP_PERIOD) });
  return `otpauth://totp/${label}?${params.toString()}`;
}

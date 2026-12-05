/**
 * Коды входа по SMS (ТЗ 13; задача безопасности «Вход по SMS-коду»).
 * Только для сервера: модуль использует node:crypto.
 *
 * — код из 6 цифр из криптостойкого генератора;
 * — в базе хранится только HMAC-SHA256(pepper, телефон + код), не сам код;
 * — код живёт 5 минут, 5 попыток ввода, повтор не чаще раза в 60 с;
 * — не больше 5 кодов на номер и 20 на IP в час;
 * — сравнение за постоянное время.
 */
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { DEFAULT_SETTINGS, type PlatformSettings } from "../settings";

export const OTP_LENGTH = 6;
const MIN_PEPPER_LENGTH = 32;

export function generateOtp(): string {
  return randomInt(0, 10 ** OTP_LENGTH).toString().padStart(OTP_LENGTH, "0");
}

export function hashOtp(pepper: string, phone: string, code: string): string {
  if (pepper.length < MIN_PEPPER_LENGTH) throw new Error("OTP pepper is too short");
  return createHmac("sha256", pepper).update(`${phone}:${code}`).digest("hex");
}

export function verifyOtpHash(pepper: string, phone: string, code: string, storedHash: string): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const a = Buffer.from(hashOtp(pepper, phone, code), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface OtpChallengeState {
  createdAt: Date;
  attempts: number;
  consumed: boolean;
}

export type OtpCheck = { ok: true } | { ok: false; reason: "expired" | "too_many_attempts" | "consumed" };

/** Можно ли ещё проверять код (до сравнения хэша). */
export function checkChallenge(
  c: OtpChallengeState,
  now: Date,
  s: PlatformSettings["auth"] = DEFAULT_SETTINGS.auth,
): OtpCheck {
  if (c.consumed) return { ok: false, reason: "consumed" };
  if (c.attempts >= s.otpMaxAttempts) return { ok: false, reason: "too_many_attempts" };
  if (now.getTime() - c.createdAt.getTime() > s.otpTtlSeconds * 1000) return { ok: false, reason: "expired" };
  return { ok: true };
}

export type SendDecision = { ok: true } | { ok: false; reason: "cooldown" | "phone_limit" | "ip_limit"; retryAfterSeconds: number };

/**
 * Решение «отправлять ли новый код». На вход — времена предыдущих отправок
 * за последний час по этому номеру и по этому IP (из базы или Redis).
 */
export function decideSend(
  now: Date,
  phoneSends: readonly Date[],
  ipSends: readonly Date[],
  s: PlatformSettings["auth"] = DEFAULT_SETTINGS.auth,
): SendDecision {
  const t = now.getTime();
  const hourAgo = t - 3_600_000;
  const phoneHour = phoneSends.filter((d) => d.getTime() > hourAgo).sort((a, b) => a.getTime() - b.getTime());
  const ipHour = ipSends.filter((d) => d.getTime() > hourAgo).sort((a, b) => a.getTime() - b.getTime());
  const last = phoneHour.at(-1);
  if (last) {
    const wait = s.otpResendCooldownSeconds - Math.floor((t - last.getTime()) / 1000);
    if (wait > 0) return { ok: false, reason: "cooldown", retryAfterSeconds: wait };
  }
  if (phoneHour.length >= s.otpMaxPerPhonePerHour) {
    const oldest = phoneHour[0] as Date;
    return { ok: false, reason: "phone_limit", retryAfterSeconds: Math.ceil((oldest.getTime() + 3_600_000 - t) / 1000) };
  }
  if (ipHour.length >= s.otpMaxPerIpPerHour) {
    const oldest = ipHour[0] as Date;
    return { ok: false, reason: "ip_limit", retryAfterSeconds: Math.ceil((oldest.getTime() + 3_600_000 - t) / 1000) };
  }
  return { ok: true };
}

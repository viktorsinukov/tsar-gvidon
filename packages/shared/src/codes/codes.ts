/**
 * Публичные коды: реферальные (gvidon.ru/r/CODE) и сертификаты (GVD-XXXX-XX).
 * Алфавит без похожих символов (0/O, 1/I/L), генерация — криптостойкая.
 * Только для сервера.
 */
import { randomInt } from "node:crypto";

export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

function randomString(length: number): string {
  let s = "";
  for (let i = 0; i < length; i++) s += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
  return s;
}

export function generateReferralCode(): string {
  return randomString(7);
}

export function generateCertificateCode(): string {
  return `GVD-${randomString(4)}-${randomString(2)}`;
}

const CERT_RE = new RegExp(`^GVD-[${CODE_ALPHABET}]{4}-[${CODE_ALPHABET}]{2}$`);
const REF_RE = new RegExp(`^[${CODE_ALPHABET}]{7}$`);

export function normalizeCertificateCode(input: string): string {
  const raw = input.toUpperCase().replace(/[^0-9A-Z]/g, "");
  const body = raw.startsWith("GVD") ? raw.slice(3) : raw;
  return body.length === 6 ? `GVD-${body.slice(0, 4)}-${body.slice(4)}` : input.trim().toUpperCase();
}

export function isCertificateCode(input: string): boolean {
  return CERT_RE.test(normalizeCertificateCode(input));
}

export function isReferralCode(input: string): boolean {
  return REF_RE.test(input);
}

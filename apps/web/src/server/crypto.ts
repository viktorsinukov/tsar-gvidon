import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { env } from "./env";

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** IP храним только как HMAC: для лимитов и журнала хватает, сам адрес не восстановить. */
export function hashIp(ip: string): string {
  return createHmac("sha256", env().SESSION_SECRET).update(`ip:${ip}`).digest("hex").slice(0, 32);
}

/**
 * Адрес клиента. X-Forwarded-For доверяем только за нашим балансировщиком
 * (TRUST_PROXY=1), иначе его может подделать кто угодно.
 */
export function clientIp(headers: Headers): string {
  if (env().TRUST_PROXY === "1") {
    const xff = headers.get("x-forwarded-for");
    const first = xff?.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip") ?? "unknown";
}

import { createHmac } from "node:crypto";

/**
 * Журнал событий безопасности (ТЗ 15): одна строка JSON в stdout на событие — облако собирает её в Cloud Logging.
 * Без персональных данных: вместо IP — HMAC-отпечаток (сопоставить можно, восстановить нельзя), без телефонов и тел запросов.
 */
export type SecurityEvent = "rate_limited" | "csrf_rejected" | "admin_ip_denied" | "auth_failed" | "staff_2fa_failed" | "access_denied" | "staff_permission_denied";

export function ipFingerprint(ip: string): string {
  const secret = process.env.SESSION_SECRET ?? "dev";
  return createHmac("sha256", secret).update(`ip:${ip}`).digest("hex").slice(0, 16);
}

export function securityEvent(event: SecurityEvent, data: { ip?: string; path?: string; method?: string; reason?: string; class?: string }) {
  const { ip, ...rest } = data;
  const line = { ts: new Date().toISOString(), level: "warn", kind: "security", event, ...(ip ? { ipf: ipFingerprint(ip) } : {}), ...rest };
  console.warn(JSON.stringify(line));
}

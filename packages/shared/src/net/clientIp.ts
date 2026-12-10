// Без node:net — модуль входит в браузерный индекс пакета.
const V4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const V6 = /^[0-9a-f:.]{2,45}$/i;
const isIP = (v: string): boolean => V4.test(v) || (v.includes(":") && V6.test(v));

/**
 * Адрес клиента за доверенными прокси.
 * X-Forwarded-For дописывается справа: каждый прокси добавляет адрес того, кто к нему пришёл.
 * Левые записи присылает сам клиент и может подделать, поэтому берём запись trustedHops-ю справа —
 * её дописал самый дальний из наших прокси. trustedHops = 0 — заголовку не доверяем.
 * Число прокси — свойство развёртывания (TRUST_PROXY): сверять с живым трафиком после выкладки.
 */
export function pickClientIp(input: { xff: string | null; realIp: string | null; trustedHops: number }): string {
  const fallback = input.realIp && isIP(input.realIp.trim()) ? input.realIp.trim() : "unknown";
  if (!(input.trustedHops > 0) || !input.xff) return fallback;
  const parts = input.xff.split(",").map((p) => p.trim()).filter(Boolean);
  const candidate = parts.at(-input.trustedHops);
  // Записей меньше, чем прокси, — .at() вернёт undefined: заголовку не доверяем
  if (!candidate || !isIP(candidate)) return fallback;
  return candidate;
}

/** TRUST_PROXY из окружения → число доверенных прокси ("1" — один; пусто, "0" или мусор — ноль). */
export function trustedProxyHops(value: string | undefined): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n > 0 && n < 10 ? n : 0;
}

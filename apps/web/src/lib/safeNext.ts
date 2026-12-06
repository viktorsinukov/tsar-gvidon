/**
 * Куда вернуть после входа. Только свой сайт: путь с одним «/» в начале,
 * без «//», «\\» и управляющих символов — защита от открытого редиректа.
 */
export function safeNext(raw: unknown, fallback = "/account"): string {
  if (typeof raw !== "string" || raw.length > 2000) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\") || [...raw].some((c) => c.charCodeAt(0) < 32)) return fallback;
  return raw;
}

/**
 * Ограничение частоты запросов: фиксированное окно на ключ (обычно IP + класс запроса).
 * Работает в памяти одного экземпляра приложения — первый рубеж; второй — WAF облака.
 * Память ограничена: при переполнении удаляются ключи с истёкшим окном, затем самые старые.
 */
export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export class RateLimiter {
  private readonly hits = new Map<string, { start: number; count: number }>();

  constructor(
    readonly limit: number,
    readonly windowMs: number,
    private readonly maxKeys = 50_000,
  ) {}

  hit(key: string, now = Date.now()): RateLimitResult {
    let w = this.hits.get(key);
    if (!w || now - w.start >= this.windowMs) {
      if (!w && this.hits.size >= this.maxKeys) this.evict(now);
      w = { start: now, count: 0 };
      this.hits.set(key, w);
    }
    w.count += 1;
    const retryAfterSeconds = Math.max(1, Math.ceil((w.start + this.windowMs - now) / 1000));
    if (w.count > this.limit) return { ok: false, remaining: 0, retryAfterSeconds };
    return { ok: true, remaining: this.limit - w.count, retryAfterSeconds: 0 };
  }

  get size(): number {
    return this.hits.size;
  }

  private evict(now: number) {
    for (const [k, w] of this.hits) if (now - w.start >= this.windowMs) this.hits.delete(k);
    // Всё ещё полно — удаляем самые старые (Map хранит порядок вставки).
    const excess = this.hits.size - Math.floor(this.maxKeys * 0.9);
    if (excess > 0) {
      let i = 0;
      for (const k of this.hits.keys()) {
        if (i++ >= excess) break;
        this.hits.delete(k);
      }
    }
  }
}

export type RequestClass = "auth" | "write" | "read" | null;

/** Класс запроса для лимита: вход — строже всего, изменения — средне, чтение API — мягче; страницы не ограничиваем здесь. */
export function requestClass(method: string, path: string): RequestClass {
  if (!path.startsWith("/api/") || path === "/api/health" || path.startsWith("/api/cron/")) return null;
  if (path.startsWith("/api/auth/") || path.startsWith("/api/admin/2fa/")) return "auth";
  return method === "GET" || method === "HEAD" ? "read" : "write";
}

export const RATE_LIMITS: Record<Exclude<RequestClass, null>, { limit: number; windowMs: number }> = {
  auth: { limit: 40, windowMs: 60_000 },
  write: { limit: 240, windowMs: 60_000 },
  read: { limit: 600, windowMs: 60_000 },
};

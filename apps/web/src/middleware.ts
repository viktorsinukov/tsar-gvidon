import { NextResponse, type NextRequest } from "next/server";
import { ipAllowed, parseAllowlist, pickClientIp, RATE_LIMITS, RateLimiter, requestClass, trustedProxyHops, type Cidr } from "@gvidon/shared";
import { securityEvent } from "@/lib/securityLog";

/**
 * 1. Content-Security-Policy с одноразовым nonce на каждый запрос:
 *    браузер выполнит только наши скрипты, внедрённый чужой скрипт не запустится (защита от XSS).
 * 2. Защита от CSRF для API: изменяющие запросы принимаются только с нашего Origin.
 * 3. Админка открыта только из разрешённых сетей (ADMIN_ALLOWED_IPS).
 * 4. Ограничение частоты запросов к API по IP (вход строже, изменения средне, чтение мягче).
 */
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function expectedOrigin(req: NextRequest): string {
  return process.env.APP_ORIGIN ?? req.nextUrl.origin;
}

/**
 * Только демо в GitHub Codespaces: туннель переписывает Origin браузера на http(s)://localhost:<порт>.
 * Принимаем такой Origin, лишь если запрос пришёл через туннель на наш адрес (X-Forwarded-Host = APP_ORIGIN)
 * и браузер сам пометил его как same-origin (Sec-Fetch-Site подделать со страницы нельзя).
 */
function codespacesTunnelOrigin(req: NextRequest, origin: string): boolean {
  if (process.env.DEMO_MODE !== "1" || !process.env.APP_ORIGIN) return false;
  const host = req.headers.get("host") ?? "";
  // Туннель подставляет и http://, и https://localhost:<порт> — в зависимости от браузера
  if (!/^localhost:\d+$/.test(host) || (origin !== `http://${host}` && origin !== `https://${host}`)) return false;
  let appHost: string;
  try {
    appHost = new URL(process.env.APP_ORIGIN).host;
  } catch {
    return false;
  }
  return appHost.endsWith(".app.github.dev") && req.headers.get("x-forwarded-host") === appHost && req.headers.get("sec-fetch-site") === "same-origin";
}

let adminNets: Cidr[] | null = null;
function adminAllowlist(): Cidr[] {
  adminNets ??= parseAllowlist(process.env.ADMIN_ALLOWED_IPS ?? "");
  return adminNets;
}

const limiters = {
  auth: new RateLimiter(RATE_LIMITS.auth.limit, RATE_LIMITS.auth.windowMs),
  write: new RateLimiter(RATE_LIMITS.write.limit, RATE_LIMITS.write.windowMs),
  read: new RateLimiter(RATE_LIMITS.read.limit, RATE_LIMITS.read.windowMs),
};

function requestIp(headers: Headers): string {
  // Адрес, который дописал наш прокси (справа), а не подставленный клиентом слева
  return pickClientIp({ xff: headers.get("x-forwarded-for"), realIp: headers.get("x-real-ip"), trustedHops: trustedProxyHops(process.env.TRUST_PROXY) });
}

export function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const ip = requestIp(req.headers);

  const cls = requestClass(req.method, path);
  // Без настоящего адреса клиента (нет доверенного прокси) все запросы делили бы один счётчик — тогда не ограничиваем.
  // Локальные адреса — внутренние проверки и служебные задачи на том же сервере.
  if (cls && ip !== "unknown" && ip !== "127.0.0.1" && ip !== "::1") {
    const r = limiters[cls].hit(`${cls}:${ip}`);
    if (!r.ok) {
      securityEvent("rate_limited", { ip, path, method: req.method, class: cls });
      return NextResponse.json({ error: "rate_limited", retryAfterSeconds: r.retryAfterSeconds }, { status: 429, headers: { "Retry-After": String(r.retryAfterSeconds), "Cache-Control": "no-store" } });
    }
  }

  if (path === "/admin" || path.startsWith("/admin/") || path.startsWith("/api/admin/")) {
    const nets = adminAllowlist();
    if (nets.length > 0 && !ipAllowed(ip, nets)) {
      securityEvent("admin_ip_denied", { ip, path, method: req.method });
      // 404, а не 403: снаружи не видно, что админка вообще существует.
      return new NextResponse("Not found", { status: 404 });
    }
  }

  // Вебхук Telegram приходит без Origin; он защищён собственным секретом.
  // Вебхуки внешних сервисов приходят без Origin: Telegram проверяется секретом, ЮKassa — запросом статуса у самой ЮKassa
  if (path.startsWith("/api/") && MUTATING.has(req.method) && path !== "/api/telegram/webhook" && path !== "/api/pay/yookassa") {
    const origin = req.headers.get("origin");
    if (!origin || (origin !== expectedOrigin(req) && !codespacesTunnelOrigin(req, origin))) {
      securityEvent("csrf_rejected", { ip, path, method: req.method });
      return NextResponse.json({ error: "forbidden_origin" }, { status: 403 });
    }
  }

  const nonce = btoa(crypto.randomUUID());
  const isDev = process.env.NODE_ENV === "development";
  // Яндекс Метрика — только если задан номер счётчика (и только после согласия пользователя).
  const ym = process.env.YM_COUNTER_ID ? " https://mc.yandex.ru https://mc.yandex.com" : "";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Инлайн-стили разрешены: Next.js и React их используют, а риск от них несравнимо ниже, чем от скриптов.
    "style-src 'self' 'unsafe-inline'",
    // Подложка карт OpenStreetMap (тестовая замена Яндекс Карт): только картинки-плитки, без скриптов.
    `img-src 'self' data: blob: https://tile.openstreetmap.org${ym}`,
    "font-src 'self'",
    `connect-src 'self'${ym}`,
    "frame-src 'none'",
    // Service worker для пуш-уведомлений и манифест приложения — только с нашего домена.
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export const config = {
  runtime: "nodejs",
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};

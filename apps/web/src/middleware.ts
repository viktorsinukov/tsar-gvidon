import { NextResponse, type NextRequest } from "next/server";
import { ipAllowed, parseAllowlist, type Cidr } from "@gvidon/shared";

/**
 * 1. Content-Security-Policy с одноразовым nonce на каждый запрос:
 *    браузер выполнит только наши скрипты, внедрённый чужой скрипт не запустится (защита от XSS).
 * 2. Защита от CSRF для API: изменяющие запросы принимаются только с нашего Origin.
 * 3. Админка открыта только из разрешённых сетей (ADMIN_ALLOWED_IPS).
 */
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function expectedOrigin(req: NextRequest): string {
  return process.env.APP_ORIGIN ?? req.nextUrl.origin;
}

let adminNets: Cidr[] | null = null;
function adminAllowlist(): Cidr[] {
  adminNets ??= parseAllowlist(process.env.ADMIN_ALLOWED_IPS ?? "");
  return adminNets;
}

function requestIp(headers: Headers): string {
  if (process.env.TRUST_PROXY === "1") {
    const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip") ?? "unknown";
}

export function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (path === "/admin" || path.startsWith("/admin/") || path.startsWith("/api/admin/")) {
    const nets = adminAllowlist();
    if (nets.length > 0 && !ipAllowed(requestIp(req.headers), nets)) {
      // 404, а не 403: снаружи не видно, что админка вообще существует.
      return new NextResponse("Not found", { status: 404 });
    }
  }

  if (req.nextUrl.pathname.startsWith("/api/") && MUTATING.has(req.method)) {
    const origin = req.headers.get("origin");
    if (!origin || origin !== expectedOrigin(req)) {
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
    `img-src 'self' data: blob:${ym}`,
    "font-src 'self'",
    `connect-src 'self'${ym}`,
    "frame-src 'none'",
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

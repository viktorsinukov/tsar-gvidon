import { NextResponse, type NextRequest } from "next/server";
import { ipAllowed, parseAllowlist, pickClientIp, trustedProxyHops, type Cidr } from "@gvidon/shared";

/**
 * 1. CRM открыта только из сетей сотрудников (CRM_ALLOWED_IPS); снаружи — 404, будто её нет.
 * 2. CSRF: изменяющие запросы — только со своего Origin.
 * 3. Content-Security-Policy с одноразовым nonce: чужой скрипт не выполнится.
 */
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
let nets: Cidr[] | null = null;

function requestIp(headers: Headers): string {
  // Адрес, который дописал наш прокси (справа), а не подставленный клиентом слева
  return pickClientIp({ xff: headers.get("x-forwarded-for"), realIp: headers.get("x-real-ip"), trustedHops: trustedProxyHops(process.env.TRUST_PROXY) });
}

export function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  // События оператора телефонии приходят с его серверов: вместо списка сетей — секрет в заголовке (проверка в обработчике)
  const telephonyHook = /^\/api\/telephony\/(?!live$)[a-z]+$/.test(path);
  if (path !== "/api/health" && !telephonyHook) {
    nets ??= parseAllowlist(process.env.CRM_ALLOWED_IPS ?? "");
    if (nets.length > 0 && !ipAllowed(requestIp(req.headers), nets)) return new NextResponse("Not found", { status: 404 });
  }
  if (MUTATING.has(req.method) && !telephonyHook) {
    const origin = req.headers.get("origin");
    if (!origin || origin !== (process.env.CRM_ORIGIN ?? req.nextUrl.origin)) return NextResponse.json({ error: "forbidden_origin" }, { status: 403 });
  }
  const nonce = btoa(crypto.randomUUID());
  const isDev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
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
  matcher: [{ source: "/((?!_next/static|favicon.ico).*)" }],
};

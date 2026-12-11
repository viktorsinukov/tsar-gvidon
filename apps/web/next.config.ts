import path from "node:path";
import type { NextConfig } from "next";

// Статичные заголовки безопасности для всех ответов.
// Content-Security-Policy с nonce выставляется в src/proxy.ts.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-site" },
  {
    key: "Permissions-Policy",
    // Камера и геолокация понадобятся для фото-актов и адреса — разрешаем только своему сайту.
    value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), interest-cohort=()",
  },
];

const config: NextConfig = {
  // Автономная сборка для контейнера: только нужные файлы, без node_modules целиком.
  output: "standalone",
  outputFileTracingRoot: path.resolve(process.cwd(), "../.."),
  // Prisma 7: среда выполнения клиента (с wasm-компилятором запросов) — трассировщик в pnpm-монорепозитории сам её не находит.
  outputFileTracingIncludes: {
    "/**": ["../../node_modules/.pnpm/@prisma+client*/node_modules/@prisma/client/runtime/**"],
  },
  experimental: {
    // Фото до 10 МБ проходят через proxy (src/proxy.ts) целиком.
    proxyClientMaxBodySize: "12mb",
  },
  // Метатеги (description, Open Graph, verification) — всегда в <head> исходного HTML, а не потоком в конце страницы:
  // так их видят любые поисковики, Lighthouse и превью ссылок в мессенджерах
  htmlLimitedBots: /.*/,
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ["@gvidon/shared", "@gvidon/db"],
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default config;

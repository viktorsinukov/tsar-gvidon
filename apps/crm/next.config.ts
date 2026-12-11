import path from "node:path";
import type { NextConfig } from "next";

// CRM — внутреннее приложение сотрудников: никаких встраиваний, ссылок наружу с адресом и кэширования страниц.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // same-origin, а не no-referrer: при no-referrer браузер шлёт «Origin: null» в формах и проверка CSRF их отклоняет
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(), payment=(), usb=(), interest-cohort=()" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.resolve(process.cwd(), "../.."),
  outputFileTracingIncludes: {
    "/**": ["../../node_modules/.pnpm/@prisma+client*/node_modules/@prisma/client/runtime/**"],
  },
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ["@gvidon/shared", "@gvidon/db"],
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],
  async headers() {
    return [{ source: "/:path*", headers: [...securityHeaders, { key: "Cache-Control", value: "no-store" }] }];
  },
};

export default config;

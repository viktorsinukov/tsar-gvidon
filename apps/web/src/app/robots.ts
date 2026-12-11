import type { MetadataRoute } from "next";

export const dynamic = "force-dynamic";

/** До запуска (SITE_INDEXABLE != 1) сайт закрыт для поисковиков целиком. Кабинеты и API не индексируются никогда. */
export default function robots(): MetadataRoute.Robots {
  const base = process.env.APP_ORIGIN ?? "http://localhost:3000";
  if (process.env.SITE_INDEXABLE !== "1") return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/owner", "/account", "/api/", "/checkout", "/login", "/become-owner", "/driver", "/become-driver", "/master", "/become-bather", "/demo", "/podarok/", "/search", "/a/"] }],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}

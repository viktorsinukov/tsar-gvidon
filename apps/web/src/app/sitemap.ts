import type { MetadataRoute } from "next";
import { prisma } from "@gvidon/db";
import { CITIES, citySlug } from "@gvidon/shared";
import { LEGAL_DOCS } from "@/content/legal";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.APP_ORIGIN ?? "http://localhost:3000";
  const baths = await prisma.bath.findMany({ where: { status: "published" }, select: { id: true, updatedAt: true }, take: 5000 });
  return [
    { url: `${base}/`, changeFrequency: "daily", priority: 1 },
    { url: `${base}/arenda-bani`, changeFrequency: "weekly", priority: 0.8 },
    ...CITIES.map((c) => ({ url: `${base}/arenda-bani/${citySlug(c.name)}`, changeFrequency: "daily" as const, priority: 0.8 })),
    ...baths.map((b) => ({ url: `${base}/baths/${b.id}`, lastModified: b.updatedAt, changeFrequency: "weekly" as const, priority: 0.6 })),
    ...LEGAL_DOCS.map((d) => ({ url: `${base}/legal/${d.slug}`, changeFrequency: "monthly" as const, priority: 0.2 })),
  ];
}

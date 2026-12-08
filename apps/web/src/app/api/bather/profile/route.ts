import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, type Prisma } from "@gvidon/db";
import { findCity } from "@gvidon/shared";
import { requireBather } from "@/server/bathers";
import { noStore, parseJson } from "@/server/http";

const Body = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    title: z.string().trim().min(2).max(60).optional(),
    about: z.string().trim().max(2000).optional(),
    experienceYears: z.number().int().min(0).max(60).optional(),
    services: z.array(z.object({ title: z.string().trim().min(2).max(80), priceFrom: z.number().int().min(0).max(500_000) }).strict()).max(12).optional(),
    brings: z.array(z.string().trim().min(2).max(60)).max(10).optional(),
    days: z.array(z.number().int().min(1).max(7)).max(7).optional(),
    fromMinute: z.number().int().min(0).max(1440).optional(),
    toMinute: z.number().int().min(0).max(1440).optional(),
    radiusKm: z.number().int().min(5).max(200).optional(),
    city: z.string().trim().min(2).max(120).optional(),
    onLine: z.boolean().optional(),
  })
  .strict();

/** Анкета мастера (прототип 10.0) и «На линии · принимаю заявки». */
export async function PATCH(req: Request) {
  const b = await requireBather();
  if (!b) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { name, city: cityName, services, days, ...rest } = parsed.data;
  const city = cityName ? findCity(cityName) : null;
  if (cityName && !city) return NextResponse.json({ error: "unknown_city" }, { status: 422, headers: noStore });
  if (rest.fromMinute !== undefined && rest.toMinute !== undefined && rest.fromMinute >= rest.toMinute) return NextResponse.json({ error: "validation_failed", fields: ["toMinute"] }, { status: 422, headers: noStore });
  await prisma.batherProfile.update({
    where: { userId: b.session.userId },
    data: {
      ...rest,
      ...(services ? { services: services as unknown as Prisma.InputJsonValue } : {}),
      ...(days ? { days: [...new Set(days)].sort() } : {}),
      ...(city ? { cityName: city.name, baseLat: city.lat, baseLng: city.lng } : {}),
    },
  });
  if (name) await prisma.user.update({ where: { id: b.session.userId }, data: { name } });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { findCity } from "@gvidon/shared";
import { requireDriver } from "@/server/drivers";
import { noStore, parseJson } from "@/server/http";

const Body = z
  .object({
    onLine: z.boolean().optional(),
    radiusKm: z.number().int().min(5).max(500).optional(),
    city: z.string().trim().min(2).max(80).optional(),
  })
  .strict();

/** «На линии», радиус и база водителя. Выйти на линию можно только после проверки. */
export async function PATCH(req: Request) {
  const d = await requireDriver();
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { onLine, radiusKm, city } = parsed.data;
  if (onLine && d.status !== "verified") return NextResponse.json({ error: "not_verified" }, { status: 409, headers: noStore });
  const c = city ? findCity(city) : null;
  if (city && !c) return NextResponse.json({ error: "unknown_city", fields: ["city"] }, { status: 422, headers: noStore });
  await prisma.driverProfile.update({
    where: { userId: d.session.userId },
    data: { ...(onLine !== undefined ? { onLine } : {}), ...(radiusKm ? { radiusKm } : {}), ...(c ? { cityName: c.name, baseLat: c.lat, baseLng: c.lng } : {}) },
  });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

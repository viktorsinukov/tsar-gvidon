import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { findCity, innMatchesLegalForm } from "@gvidon/shared";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";
import { audit } from "@/server/staff";

const Body = z
  .object({
    name: z.string().trim().min(2).max(120),
    legalForm: z.enum(["self_employed", "sole_proprietor"]),
    inn: z.string().regex(/^\d{12}$/),
    city: z.string().trim().min(2).max(80),
    radiusKm: z.number().int().min(5).max(500),
    hasBE: z.boolean(),
    experienceYears: z.number().int().min(0).max(70),
    rules: z.literal(true),
  })
  .strict();

/** Регистрация водителя (ТЗ 7): самозанятый или ИП, база и радиус работы, правила → роль «водитель», профиль на проверке. */
export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  if (!innMatchesLegalForm(d.inn, d.legalForm)) return NextResponse.json({ error: "invalid_inn", fields: ["inn"] }, { status: 422, headers: noStore });
  const city = findCity(d.city);
  if (!city) return NextResponse.json({ error: "unknown_city", fields: ["city"] }, { status: 422, headers: noStore });
  if (await prisma.driverProfile.findUnique({ where: { userId: session.userId } })) return NextResponse.json({ error: "already_driver" }, { status: 409, headers: noStore });

  await prisma.$transaction([
    prisma.user.update({ where: { id: session.userId }, data: { name: d.name } }),
    prisma.driverProfile.create({
      data: {
        userId: session.userId,
        legalForm: d.legalForm,
        inn: d.inn,
        cityName: city.name,
        baseLat: city.lat,
        baseLng: city.lng,
        radiusKm: d.radiusKm,
        hasBE: d.hasBE,
        experienceYears: d.experienceYears,
        rulesAcceptedAt: new Date(),
      },
    }),
    prisma.userRole.upsert({ where: { userId_role: { userId: session.userId, role: "driver" } }, create: { userId: session.userId, role: "driver" }, update: {} }),
    prisma.session.update({ where: { id: session.id }, data: { activeRole: "driver" } }),
  ]);
  await audit(session.userId, "driver.onboard", hashIp(clientIp(req.headers)), { legalForm: d.legalForm, city: city.name });
  return NextResponse.json({ ok: true }, { status: 201, headers: noStore });
}

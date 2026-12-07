import { NextResponse } from "next/server";
import { z } from "zod";
import { findCity } from "@gvidon/shared";
import { becomeBather } from "@/server/bathers";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";
import { audit } from "@/server/staff";

const Body = z
  .object({
    name: z.string().trim().min(2).max(80),
    city: z.string().trim().min(2).max(120),
    radiusKm: z.number().int().min(5).max(200),
    experienceYears: z.number().int().min(0).max(60),
    about: z.string().trim().max(2000).default(""),
    rules: z.literal(true),
  })
  .strict();

/** «Стать банщиком»: анкета мастера и согласие с правилами (не приехал после подтверждения — штраф и блокировка). */
export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { name, city, radiusKm, experienceYears, about } = parsed.data;
  const c = findCity(city);
  if (!c) return NextResponse.json({ error: "unknown_city" }, { status: 422, headers: noStore });
  await becomeBather(session.userId, { name, cityName: c.name, lat: c.lat, lng: c.lng, radiusKm, experienceYears, about });
  await audit(session.userId, "bather.onboard", hashIp(clientIp(req.headers)));
  return NextResponse.json({ ok: true }, { status: 201, headers: noStore });
}

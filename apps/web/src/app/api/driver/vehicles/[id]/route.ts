import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { requireDriver } from "@/server/drivers";
import { noStore, parseJson } from "@/server/http";

const Body = z.object({ osagoUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict();

/** Обновить срок ОСАГО (после нового полиса напоминание снова сработает за 14 дней до конца). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const d = await requireDriver();
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  const until = new Date(`${parsed.data.osagoUntil}T20:59:59Z`);
  if (Number.isNaN(until.getTime()) || until < new Date()) return NextResponse.json({ error: "invalid_date", fields: ["osagoUntil"] }, { status: 422, headers: noStore });
  const r = await prisma.vehicle.updateMany({ where: { id, driverId: d.session.userId }, data: { osagoUntil: until, osagoRemindedAt: null } });
  if (r.count === 0) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

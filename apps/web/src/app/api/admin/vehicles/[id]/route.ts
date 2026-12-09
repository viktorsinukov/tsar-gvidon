import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp } from "@/server/crypto";
import { REQUIRED_VEHICLE_DOCS, docsOf } from "@/server/drivers";
import { noStore, parseJson } from "@/server/http";
import { audit, requirePermission } from "@/server/staff";

const Body = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("approve") }).strict(),
  z.object({ decision: z.literal("reject"), note: z.string().trim().min(5).max(1000) }).strict(),
]);

/** Проверка транспорта: СТС обязательно, для машины — срок ОСАГО. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePermission(req.headers, "moderation.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const v = await prisma.vehicle.findUnique({ where: { id } });
  if (!v) return new NextResponse("Not found", { status: 404 });
  const ipHash = hashIp(clientIp(req.headers));
  if (parsed.data.decision === "approve") {
    const have = new Set((await docsOf(v.driverId, v.id)).map((d) => d.docType));
    const missing: string[] = REQUIRED_VEHICLE_DOCS.filter((k) => !have.has(k));
    if (v.kind === "car" && (!v.osagoUntil || v.osagoUntil < new Date())) missing.push("osago_until");
    if (missing.length) return NextResponse.json({ error: "incomplete", missing }, { status: 422, headers: noStore });
    await prisma.vehicle.update({ where: { id }, data: { status: "verified", moderationNote: null } });
    await audit(staff.session.userId, "moderation.vehicle.approve", ipHash, {}, { type: "vehicle", id });
  } else {
    await prisma.vehicle.update({ where: { id }, data: { status: "rejected", moderationNote: parsed.data.note } });
    await audit(staff.session.userId, "moderation.vehicle.reject", ipHash, { note: parsed.data.note }, { type: "vehicle", id });
  }
  return NextResponse.json({ ok: true }, { headers: noStore });
}

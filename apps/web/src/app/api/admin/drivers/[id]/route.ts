import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp } from "@/server/crypto";
import { DRIVER_DOCS, docsOf } from "@/server/drivers";
import { noStore, parseJson } from "@/server/http";
import { smsSender } from "@/server/sms";
import { audit, requirePermission } from "@/server/staff";

const Body = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("approve") }).strict(),
  z.object({ decision: z.enum(["reject", "block"]), note: z.string().trim().min(5).max(1000) }).strict(),
]);

/** Проверка водителя: документы на месте → допуск; иначе — вернуть с причиной или заблокировать. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePermission(req.headers, "moderation.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const p = await prisma.driverProfile.findUnique({ where: { userId: id }, include: { user: { select: { phone: true } } } });
  if (!p) return new NextResponse("Not found", { status: 404 });
  const ipHash = hashIp(clientIp(req.headers));
  if (parsed.data.decision === "approve") {
    const have = new Set((await docsOf(id, null)).map((d) => d.docType));
    const missing = Object.keys(DRIVER_DOCS).filter((k) => !have.has(k));
    if (missing.length) return NextResponse.json({ error: "incomplete", missing }, { status: 422, headers: noStore });
    await prisma.driverProfile.update({ where: { userId: id }, data: { status: "verified", moderationNote: null } });
    await audit(staff.session.userId, "moderation.driver.approve", ipHash, {}, { type: "driver", id });
    await smsSender().send(p.user.phone, "Царь Гвидон: вы прошли проверку водителя. Добавьте машину и выходите на линию.").catch(() => undefined);
  } else {
    const status = parsed.data.decision === "block" ? "blocked" : "rejected";
    await prisma.driverProfile.update({ where: { userId: id }, data: { status, moderationNote: parsed.data.note, onLine: false } });
    await audit(staff.session.userId, `moderation.driver.${parsed.data.decision}`, ipHash, { note: parsed.data.note }, { type: "driver", id });
  }
  return NextResponse.json({ ok: true }, { headers: noStore });
}

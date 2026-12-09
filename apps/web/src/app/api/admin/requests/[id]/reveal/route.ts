import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore } from "@/server/http";
import { revealRequestPhone } from "@/server/serviceRequests";
import { audit, requirePermission } from "@/server/staff";

/** Полный номер для звонка по заявке — каждое открытие записывается в журнал. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePermission(req.headers, "requests.pii");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const r = await prisma.serviceRequest.findUnique({ where: { id }, select: { id: true, phoneEnc: true } });
  if (!r) return new NextResponse("Not found", { status: 404 });
  await audit(staff.session.userId, "admin.requests.reveal_phone", hashIp(clientIp(req.headers)), {}, { type: "service_request", id });
  return NextResponse.json({ ok: true, phone: revealRequestPhone(r) }, { headers: noStore });
}

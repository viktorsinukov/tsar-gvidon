import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore } from "@/server/http";
import { audit, requirePermission } from "@/server/staff";

/** Отметить выплату перечисленной (до интеграции с банком). После отметки выплата неизменяема. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePermission(req.headers, "payouts.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const r = await prisma.payout.updateMany({ where: { id, status: "pending" }, data: { status: "paid", paidAt: new Date() } });
  if (r.count === 0) return NextResponse.json({ error: "wrong_status" }, { status: 409, headers: noStore });
  await audit(staff.session.userId, "payouts.paid", hashIp(clientIp(req.headers)), {}, { type: "payout", id });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

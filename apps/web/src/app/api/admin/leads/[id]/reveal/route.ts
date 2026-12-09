import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore } from "@/server/http";
import { revealLeadPhone } from "@/server/leads";
import { audit, requirePermission } from "@/server/staff";

/** Показать полный номер для звонка — каждое открытие записывается в журнал. «Не беспокоить» — номер не выдаётся. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePermission(req.headers, "leads.pii");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const lead = await prisma.ownerLead.findUnique({ where: { id }, select: { id: true, phoneEnc: true, status: true } });
  if (!lead) return new NextResponse("Not found", { status: 404 });
  if (lead.status === "do_not_contact") return NextResponse.json({ error: "do_not_contact" }, { status: 409, headers: noStore });
  await audit(staff.session.userId, "admin.leads.reveal_phone", hashIp(clientIp(req.headers)), {}, { type: "lead", id });
  return NextResponse.json({ ok: true, phone: revealLeadPhone(lead) }, { headers: noStore });
}

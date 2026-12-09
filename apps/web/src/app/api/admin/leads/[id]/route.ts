import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { audit, requirePermission } from "@/server/staff";

const Body = z
  .object({
    status: z.enum(["new", "invited", "registered", "declined", "do_not_contact"]).optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();

/** Статус и заметка по лиду. «Приглашён» ставит дату приглашения. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePermission(req.headers, "leads.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const { status, note } = parsed.data;
  const r = await prisma.ownerLead.updateMany({
    where: { id },
    data: { ...(status ? { status, ...(status === "invited" ? { invitedAt: new Date() } : {}) } : {}), ...(note !== undefined ? { note: note || null } : {}) },
  });
  if (r.count === 0) return new NextResponse("Not found", { status: 404 });
  await audit(staff.session.userId, "admin.leads.update", hashIp(clientIp(req.headers)), { status: status ?? null }, { type: "lead", id });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

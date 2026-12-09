import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { saveCustomRole } from "@/server/roles";
import { audit, requirePermission } from "@/server/staff";

const Body = z
  .object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(2).max(60),
    permissions: z.array(z.string().max(40)).max(80),
  })
  .strict();

const STATUS = { restricted_permission: 400, bad_permissions: 400, escalation: 403, name_taken: 409, not_found: 404 } as const;

/** Создать или изменить свою роль (набор галочек). */
export async function POST(req: Request) {
  const staff = await requirePermission(req.headers, "roles.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const r = await saveCustomRole(staff.perms, parsed.data);
  if ("error" in r) return NextResponse.json(r, { status: STATUS[r.error as keyof typeof STATUS] ?? 400, headers: noStore });
  await audit(staff.session.userId, parsed.data.id ? "roles.update" : "roles.create", hashIp(clientIp(req.headers)), { name: parsed.data.name, permissions: parsed.data.permissions }, { type: "staff_role", id: r.id });
  return NextResponse.json({ ok: true, id: r.id }, { headers: noStore });
}

/** Удалить свою роль: сотрудники с ней теряют её права сразу. */
export async function DELETE(req: Request) {
  const staff = await requirePermission(req.headers, "roles.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const role = await prisma.staffCustomRole.findUnique({ where: { id }, select: { name: true, _count: { select: { members: true } } } });
  if (!role) return new NextResponse("Not found", { status: 404 });
  await prisma.staffCustomRole.delete({ where: { id } });
  await audit(staff.session.userId, "roles.delete", hashIp(clientIp(req.headers)), { name: role.name, members: role._count.members }, { type: "staff_role", id });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

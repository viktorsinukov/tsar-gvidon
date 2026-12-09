import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { SYSTEM_ROLE_KEYS, setStaffRoles } from "@/server/roles";
import { audit, requirePermission } from "@/server/staff";

const Body = z
  .object({
    phone: z.string().trim().min(10).max(20),
    systemRoles: z.array(z.enum(SYSTEM_ROLE_KEYS as [string, ...string[]])).max(10),
    customRoleIds: z.array(z.string().uuid()).max(20),
  })
  .strict();

const STATUS = { user_not_found: 404, not_found: 404, escalation: 403, last_admin: 409, self_change: 409, restricted_permission: 400, bad_permissions: 400, name_taken: 409 } as const;

/** Назначить сотруднику роли (полная замена). Пустые списки — сотрудник теряет доступ к админке. */
export async function POST(req: Request) {
  const staff = await requirePermission(req.headers, "roles.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { phone, systemRoles, customRoleIds } = parsed.data;
  const r = await setStaffRoles({ userId: staff.session.userId, perms: staff.perms }, { phone, systemRoles: systemRoles as typeof SYSTEM_ROLE_KEYS, customRoleIds });
  if ("error" in r) return NextResponse.json(r, { status: STATUS[r.error], headers: noStore });
  await audit(staff.session.userId, "staff.roles_set", hashIp(clientIp(req.headers)), { systemRoles, customRoleIds }, { type: "user", id: r.userId });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

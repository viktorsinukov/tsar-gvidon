import { NextResponse } from "next/server";
import { z } from "zod";
import { adminBrandStatus } from "@/server/brand";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { audit, requirePermission } from "@/server/staff";

const Body = z
  .object({
    status: z.enum(["awaiting", "arrived"]),
    arrivesOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    tags: z.array(z.string().trim().regex(/^[A-Za-z0-9-]{3,20}$/)).max(99).optional(),
  })
  .strict();

/** Отдел закупок: дата поставки фирменного инвентаря владельцу и «доставлено на стоянку». */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePermission(req.headers, "brand.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const { status, arrivesOn, tags } = parsed.data;
  const ok = await adminBrandStatus(staff.session.userId, id, { status, arrivesOn: arrivesOn ? new Date(`${arrivesOn}T00:00:00Z`) : undefined, tags });
  if (!ok) return NextResponse.json({ error: "bad_state" }, { status: 409, headers: noStore });
  await audit(staff.session.userId, "admin.brand.update", hashIp(clientIp(req.headers)), { status }, { type: "brand_stock", id });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

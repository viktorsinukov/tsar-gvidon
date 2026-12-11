import { NextResponse } from "next/server";
import { z } from "zod";
import { setCampaignActive } from "@/server/ads";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { audit, requirePermission } from "@/server/staff";

const Body = z.object({ active: z.boolean() }).strict();

/** Маркетинг: включить или выключить рекламную ссылку. Выключенная ведёт на главную без бонуса. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePermission(req.headers, "ads.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  if (!(await setCampaignActive(id, parsed.data.active))) return new NextResponse("Not found", { status: 404 });
  await audit(staff.session.userId, "admin.ads.toggle", hashIp(clientIp(req.headers)), { active: parsed.data.active }, { type: "ad_campaign", id });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

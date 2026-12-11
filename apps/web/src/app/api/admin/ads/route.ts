import { NextResponse } from "next/server";
import { z } from "zod";
import { createCampaign } from "@/server/ads";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { audit, requirePermission } from "@/server/staff";

const Body = z.object({ title: z.string().trim().min(3).max(120) }).strict();

/** Маркетинг: новая рекламная ссылка /a/<code>. */
export async function POST(req: Request) {
  const staff = await requirePermission(req.headers, "ads.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const c = await createCampaign(staff.session.userId, parsed.data.title);
  await audit(staff.session.userId, "admin.ads.create", hashIp(clientIp(req.headers)), { code: c.code }, { type: "ad_campaign", id: c.id });
  return NextResponse.json({ id: c.id, code: c.code }, { headers: noStore });
}

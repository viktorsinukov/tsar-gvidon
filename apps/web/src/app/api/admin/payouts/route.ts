import { NextResponse } from "next/server";
import { z } from "zod";
import { lastClosedPeriod } from "@gvidon/shared";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { buildRegistry } from "@/server/ledger";
import { audit, requirePermission } from "@/server/staff";

const Body = z.object({ periodIndex: z.number().int().min(0).max(10_000) }).strict();

/** Сформировать реестр выплат за закрытый период (финансист или администратор). */
export async function POST(req: Request) {
  const staff = await requirePermission(req.headers, "payouts.edit");
  if (!staff) return new NextResponse("Not found", { status: 404 });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  if (parsed.data.periodIndex > lastClosedPeriod(new Date()).index) return NextResponse.json({ error: "period_open" }, { status: 409, headers: noStore });
  const r = await buildRegistry(parsed.data.periodIndex);
  await audit(staff.session.userId, "payouts.build", hashIp(clientIp(req.headers)), { periodIndex: parsed.data.periodIndex, ...r }, { type: "payouts" });
  return NextResponse.json({ ok: true, ...r }, { headers: noStore });
}

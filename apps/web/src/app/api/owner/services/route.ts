import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { chargeSubscriptions } from "@/server/ledger";
import { requireOwner } from "@/server/owner";
import { audit } from "@/server/staff";

const Body = z.object({ code: z.enum(["show_extras", "push", "demand", "breach_pickup", "review_gift"]), active: z.boolean() }).strict();

/** Подключить или отключить платную услугу. Абонплата за текущий месяц — сразу при подключении. */
export async function POST(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const uid = owner.session.userId;
  const { code, active } = parsed.data;
  await prisma.ownerService.upsert({ where: { ownerId_code: { ownerId: uid, code } }, create: { ownerId: uid, code, active }, update: { active } });
  if (active) await chargeSubscriptions(new Date(), uid);
  await audit(uid, active ? "service.on" : "service.off", hashIp(clientIp(req.headers)), { code });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

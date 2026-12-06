import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { chargeSubscriptions } from "@/server/ledger";
import { requireOwner } from "@/server/owner";
import { audit } from "@/server/staff";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("switch"), tariff: z.enum(["start", "priority"]) }).strict(),
  z.object({ action: z.literal("request_brand") }).strict(),
]);

/**
 * Смена тарифа: «Старт» ↔ «Приоритет» — сразу (абонплата за текущий месяц списывается из выплат).
 * «Бренд» — по заявке: нужен договор и брендирование, решение принимает платформа.
 */
export async function POST(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const uid = owner.session.userId;
  const ipHash = hashIp(clientIp(req.headers));
  const partner = await prisma.partnerProfile.findUniqueOrThrow({ where: { userId: uid }, select: { tariff: true } });

  if (parsed.data.action === "request_brand") {
    await prisma.partnerProfile.update({ where: { userId: uid }, data: { brandRequestedAt: new Date() } });
    await audit(uid, "tariff.brand_request", ipHash);
    return NextResponse.json({ ok: true }, { headers: noStore });
  }
  if (partner.tariff === "brand") return NextResponse.json({ error: "brand_contract" }, { status: 409, headers: noStore });
  if (partner.tariff === parsed.data.tariff) return NextResponse.json({ ok: true }, { headers: noStore });
  await prisma.partnerProfile.update({ where: { userId: uid }, data: { tariff: parsed.data.tariff } });
  if (parsed.data.tariff === "priority") await chargeSubscriptions(new Date(), uid);
  await audit(uid, "tariff.switch", ipHash, { from: partner.tariff, to: parsed.data.tariff });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { BOOST } from "@gvidon/shared";
import { noStore, parseJson } from "@/server/http";
import { chargeBoost } from "@/server/ledger";
import { ownedBath, requireOwner } from "@/server/owner";

const Body = z.object({ bathId: z.string().uuid() }).strict();

/** «Поднять в поиске на 7 дней» — только для опубликованной бани; продление начинается после текущего срока. */
export async function POST(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const bath = await ownedBath(owner.session.userId, parsed.data.bathId);
  if (!bath) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  if (bath.status !== "published") return NextResponse.json({ error: "not_published" }, { status: 409, headers: noStore });
  const now = new Date();
  const current = await prisma.bathBoost.findFirst({ where: { bathId: bath.id, endsAt: { gt: now } }, orderBy: { endsAt: "desc" } });
  const startsAt = current ? current.endsAt : now;
  const boost = await prisma.bathBoost.create({ data: { bathId: bath.id, ownerId: owner.session.userId, startsAt, endsAt: new Date(startsAt.getTime() + BOOST.days * 86_400_000) } });
  await chargeBoost(owner.session.userId, boost.id);
  return NextResponse.json({ ok: true, endsAt: boost.endsAt.toISOString() }, { status: 201, headers: noStore });
}

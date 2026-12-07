import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { noStore, parseJson } from "@/server/http";
import { requireOwner } from "@/server/owner";

/** Список своих допов. */
export async function GET() {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const extras = await prisma.ownerExtra.findMany({
    where: { ownerId: owner.session.userId },
    orderBy: [{ category: "asc" }, { createdAt: "asc" }],
    select: { id: true, category: true, title: true, price: true, active: true },
  });
  return NextResponse.json({ extras: extras.map((e) => ({ ...e, price: e.price / 100 })) }, { headers: noStore });
}

const Body = z
  .object({
    category: z.enum(["brooms", "herbs_oils", "textile", "tub", "firewood_site", "tea"]),
    title: z.string().trim().min(2).max(80),
    note: z.string().trim().max(80).optional(),
    price: z.number().int().min(0).max(100_000),
  })
  .strict();

const MAX_EXTRAS = 100;

/** Добавить доп (веники, чан, полотенца и т. п.). */
export async function POST(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  if ((await prisma.ownerExtra.count({ where: { ownerId: owner.session.userId } })) >= MAX_EXTRAS) {
    return NextResponse.json({ error: "too_many" }, { status: 429, headers: noStore });
  }
  const e = await prisma.ownerExtra.create({
    data: { ownerId: owner.session.userId, category: parsed.data.category, title: parsed.data.title, note: parsed.data.note || null, price: parsed.data.price * 100 },
  });
  return NextResponse.json({ ok: true, id: e.id }, { status: 201, headers: noStore });
}

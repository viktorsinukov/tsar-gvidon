import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { noStore, parseJson } from "@/server/http";
import { requireOwner } from "@/server/owner";

type Ctx = { params: Promise<{ id: string }> };
const Body = z
  .object({ title: z.string().trim().min(2).max(80).optional(), price: z.number().int().min(0).max(100_000).optional(), active: z.boolean().optional() })
  .strict();

/** Изменить свой доп: название, цена, включён ли. */
export async function PATCH(req: Request, { params }: Ctx) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  const { price, ...rest } = parsed.data;
  const r = await prisma.ownerExtra.updateMany({
    where: { id, ownerId: owner.session.userId },
    data: { ...rest, ...(price !== undefined ? { price: price * 100 } : {}) },
  });
  if (r.count === 0) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

/** Удалить свой доп. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const r = await prisma.ownerExtra.deleteMany({ where: { id: (await params).id, ownerId: owner.session.userId } });
  if (r.count === 0) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

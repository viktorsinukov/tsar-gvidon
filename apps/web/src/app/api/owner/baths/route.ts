import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { noStore, parseJson } from "@/server/http";
import { requireOwner } from "@/server/owner";

const Body = z
  .object({
    title: z.string().trim().min(3).max(80),
    type: z.enum(["barrel", "quadro", "on_wheels", "hot_tub", "plunge_pool"]),
  })
  .strict();

const MAX_DRAFTS = 20;

/** «+ Добавить баню»: создаёт черновик, дальше — мастер. */
export async function POST(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const drafts = await prisma.bath.count({ where: { ownerId: owner.session.userId, status: "draft" } });
  if (drafts >= MAX_DRAFTS) return NextResponse.json({ error: "too_many_drafts" }, { status: 429, headers: noStore });
  const bath = await prisma.bath.create({ data: { ownerId: owner.session.userId, ...parsed.data } });
  return NextResponse.json({ id: bath.id }, { status: 201, headers: noStore });
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { batherThread } from "@/server/bathers";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";

const Body = z.object({ batherId: z.string().uuid() }).strict();

/** «Написать» мастеру из предложения: чат внутри сервиса. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const offered = await prisma.batherOffer.count({ where: { requestId: id, batherId: parsed.data.batherId } });
  if (!offered) return new NextResponse("Not found", { status: 404 });
  const t = await batherThread(id, s.userId, parsed.data.batherId);
  if (!t) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json({ threadId: t }, { headers: noStore });
}

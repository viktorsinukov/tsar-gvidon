import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@gvidon/db";
import { filterContacts } from "@gvidon/shared";
import { requireBather } from "@/server/bathers";
import { noStore, parseJson } from "@/server/http";

const Body = z.object({ text: z.string().trim().min(2).max(1000) }).strict();

/** Ответ мастера на отзыв — один раз. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await requireBather();
  if (!b) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const r = await prisma.batherReview.updateMany({ where: { id, batherId: b.session.userId, reply: null }, data: { reply: filterContacts(parsed.data.text).text } });
  if (r.count === 0) return NextResponse.json({ error: "exists" }, { status: 409, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

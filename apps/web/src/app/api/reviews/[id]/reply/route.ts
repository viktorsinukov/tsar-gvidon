import { NextResponse } from "next/server";
import { z } from "zod";
import { noStore, parseJson } from "@/server/http";
import { requireOwner } from "@/server/owner";
import { replyReview } from "@/server/reviews";

const Body = z.object({ text: z.string().trim().min(2).max(1000) }).strict();

/** Ответ владельца на отзыв — один раз. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const r = await replyReview((await params).id, owner.session.userId, parsed.data.text);
  if (r !== true) return NextResponse.json({ error: r }, { status: r === "exists" ? 409 : 404, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

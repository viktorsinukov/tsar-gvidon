import { NextResponse } from "next/server";
import { z } from "zod";
import { reviewBather } from "@/server/bathers";
import { noStore, parseJson } from "@/server/http";
import { currentSession } from "@/server/session";

const Body = z.object({ rating: z.number().int().min(1).max(5), text: z.string().trim().max(2000).default("") }).strict();

/** Отзыв о мастере после парения. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const r = await reviewBather(s.userId, id, parsed.data.rating, parsed.data.text);
  if (r !== true) return NextResponse.json({ error: r }, { status: r === "not_found" ? 404 : 409, headers: noStore });
  return NextResponse.json({ ok: true }, { status: 201, headers: noStore });
}

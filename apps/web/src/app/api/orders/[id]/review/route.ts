import { NextResponse } from "next/server";
import { z } from "zod";
import { noStore, parseJson } from "@/server/http";
import { createReview } from "@/server/reviews";
import { currentSession } from "@/server/session";

const Body = z.object({ rating: z.number().int().min(1).max(5), text: z.string().trim().max(2000).default("") }).strict();
const STATUS = { not_found: 404, not_completed: 409, exists: 409 } as const;

/** Отзыв клиента о завершённом заказе (один на заказ). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const r = await createReview((await params).id, s.userId, parsed.data.rating, parsed.data.text);
  if (typeof r === "string") return NextResponse.json({ error: r }, { status: STATUS[r], headers: noStore });
  return NextResponse.json({ ok: true, id: r.id }, { status: 201, headers: noStore });
}

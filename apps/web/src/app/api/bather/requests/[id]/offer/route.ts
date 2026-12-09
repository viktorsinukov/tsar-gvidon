import { NextResponse } from "next/server";
import { z } from "zod";
import { makeOffer, requireBather } from "@/server/bathers";
import { noStore, parseJson } from "@/server/http";

const Body = z.object({ price: z.number().int().min(500).max(100_000), includes: z.array(z.string().trim().min(2).max(60)).max(10).default([]), message: z.string().trim().max(1000).default("") }).strict();
const STATUS = { not_found: 404, closed: 409, own: 403, too_far: 409, wrong_status: 409, bad_price: 422, payment_unavailable: 503 } as const;

/** Мастер присылает свою цену за всё с выездом (прототип 10.1). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await requireBather();
  if (!b) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const r = await makeOffer(b.session.userId, id, { ...parsed.data, price: parsed.data.price * 100 });
  if (typeof r === "string") return NextResponse.json({ error: r }, { status: STATUS[r], headers: noStore });
  return NextResponse.json({ ok: true, id: r.id }, { status: 201, headers: noStore });
}

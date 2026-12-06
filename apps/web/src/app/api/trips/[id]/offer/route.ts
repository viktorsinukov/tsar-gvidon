import { NextResponse } from "next/server";
import { z } from "zod";
import { offerPrice, requireDriver } from "@/server/drivers";
import { noStore, parseJson } from "@/server/http";
import { tripResponse } from "@/server/tripRoute";

const Body = z.object({ priceRub: z.number().int().min(100).max(100_000) }).strict();

/** «Предложить цену» — встречная цена за плечо (до комиссии 10 %). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const d = await requireDriver();
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  return tripResponse(await offerPrice((await params).id, d.session.userId, parsed.data.priceRub * 100));
}

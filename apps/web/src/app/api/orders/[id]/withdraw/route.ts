import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerWithdraw } from "@/server/breach";
import { breachResponse } from "@/server/breachRoute";
import { noStore, parseJson } from "@/server/http";
import { requireOwner } from "@/server/owner";

const Body = z.object({ reason: z.string().trim().min(5).max(500) }).strict();

/** Владелец отказывается от подтверждённого заказа: срыв, штраф 15 %, клиенту — замена. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await requireOwner();
  if (!o) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  return breachResponse(await ownerWithdraw((await params).id, o.session.userId, parsed.data.reason));
}

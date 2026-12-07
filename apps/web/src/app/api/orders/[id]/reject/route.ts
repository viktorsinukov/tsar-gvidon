import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { actionResponse } from "@/server/orderRoute";
import { rejectOrder } from "@/server/orders";
import { requireOwner } from "@/server/owner";
import { audit } from "@/server/staff";

const Body = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

/** Владелец отклоняет заявку с причиной. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  const r = await rejectOrder(id, owner.session.userId, parsed.data.reason);
  if (r === true) await audit(owner.session.userId, "order.reject", hashIp(clientIp(req.headers)), {}, { type: "order", id });
  return actionResponse(r);
}

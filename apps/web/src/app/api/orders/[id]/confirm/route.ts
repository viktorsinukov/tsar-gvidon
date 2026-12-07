import { NextResponse } from "next/server";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore } from "@/server/http";
import { actionResponse } from "@/server/orderRoute";
import { confirmOrder } from "@/server/orders";
import { requireOwner } from "@/server/owner";
import { audit } from "@/server/staff";

/** Владелец подтверждает заявку (в течение 10 минут). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const { id } = await params;
  const r = await confirmOrder(id, owner.session.userId);
  if (r === true) await audit(owner.session.userId, "order.confirm", hashIp(clientIp(req.headers)), {}, { type: "order", id });
  return actionResponse(r);
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore, parseJson } from "@/server/http";
import { actionResponse } from "@/server/orderRoute";
import { cancelOrder } from "@/server/orders";
import { currentSession } from "@/server/session";
import { audit } from "@/server/staff";

const Body = z.object({ reason: z.string().trim().max(500).default("") }).strict();

/** Отмена клиентом по шкале: больше 12 ч — бесплатно, 12–3 ч — 15 %, меньше 3 ч — 30 %. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  const { id } = await params;
  const r = await cancelOrder(id, session.userId, parsed.data.reason);
  if (typeof r === "object") await audit(session.userId, "order.cancel", hashIp(clientIp(req.headers)), r, { type: "order", id });
  return actionResponse(r);
}

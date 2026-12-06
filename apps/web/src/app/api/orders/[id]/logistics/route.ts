import { NextResponse } from "next/server";
import { z } from "zod";
import { setLegMode } from "@/server/drivers";
import { noStore, parseJson } from "@/server/http";
import { requireOwner } from "@/server/owner";
import { tripResponse } from "@/server/tripRoute";

const Body = z.object({ leg: z.enum(["delivery", "pickup"]), mode: z.enum(["self", "portal"]) }).strict();

/** Владелец выбирает по каждому плечу: везу сам или ищу водителя портала. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await requireOwner();
  if (!o) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const parsed = await parseJson(req, Body);
  if ("response" in parsed) return parsed.response;
  return tripResponse(await setLegMode((await params).id, o.session.userId, parsed.data.leg, parsed.data.mode));
}

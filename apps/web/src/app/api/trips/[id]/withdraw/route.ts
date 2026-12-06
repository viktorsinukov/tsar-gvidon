import { NextResponse } from "next/server";
import { driverWithdraw } from "@/server/breach";
import { breachResponse } from "@/server/breachRoute";
import { requireDriver } from "@/server/drivers";
import { noStore } from "@/server/http";

/** Водитель отказывается от рейса: позже чем за сутки — штраф 5 000 ₽. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const d = await requireDriver();
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const r = await driverWithdraw((await params).id, d.session.userId);
  return breachResponse(typeof r === "string" ? r : { ...r });
}

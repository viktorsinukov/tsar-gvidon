import { NextResponse } from "next/server";
import { requireDriver, takeTrip } from "@/server/drivers";
import { noStore } from "@/server/http";
import { tripResponse } from "@/server/tripRoute";

/** «Взять» рейс по цене ленты — достаётся первому. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const d = await requireDriver();
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  return tripResponse(await takeTrip((await params).id, d.session.userId));
}

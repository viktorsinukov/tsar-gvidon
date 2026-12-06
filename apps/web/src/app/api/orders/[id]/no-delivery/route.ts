import { NextResponse } from "next/server";
import { reportNoDelivery } from "@/server/breach";
import { breachResponse } from "@/server/breachRoute";
import { noStore } from "@/server/http";
import { currentSession } from "@/server/session";

/** Клиент: баню не привезли (через час после времени доставки). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  return breachResponse(await reportNoDelivery((await params).id, s.userId));
}

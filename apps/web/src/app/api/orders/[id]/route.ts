import { NextResponse } from "next/server";
import { noStore } from "@/server/http";
import { orderFor, orderView } from "@/server/orders";
import { currentSession } from "@/server/session";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const loaded = await orderFor((await params).id, session.userId);
  if (!loaded) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  return NextResponse.json(orderView(loaded), { headers: noStore });
}

import { NextResponse } from "next/server";
import { currentUser } from "@/server/auth";
import { liveCalls } from "@/server/telephony";

export const dynamic = "force-dynamic";

/** Кто звонит прямо сейчас — для плашки в шапке CRM (опрос раз в 5 секунд). */
export async function GET() {
  const u = await currentUser();
  if (!u || !u.perms.has("crm.view")) return NextResponse.json({ calls: [] }, { status: 401 });
  return NextResponse.json({ calls: await liveCalls(u) }, { headers: { "Cache-Control": "no-store" } });
}

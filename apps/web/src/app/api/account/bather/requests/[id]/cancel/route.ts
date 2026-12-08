import { NextResponse } from "next/server";
import { cancelChoice } from "@/server/bathers";
import { noStore } from "@/server/http";
import { currentSession } from "@/server/session";

/** «Отменить выбор» мастера: раньше чем за сутки — деньги назад, заявка снова открыта. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const r = await cancelChoice(s.userId, id);
  if (r !== true) return NextResponse.json({ error: r }, { status: r === "not_found" ? 404 : 409, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}

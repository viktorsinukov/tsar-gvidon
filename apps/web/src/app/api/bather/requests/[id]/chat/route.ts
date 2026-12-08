import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { batherThread, requireBather } from "@/server/bathers";
import { noStore } from "@/server/http";

/** «Задать вопрос клиенту»: чат открывается после того, как мастер прислал предложение. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await requireBather();
  if (!b) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const offer = await prisma.batherOffer.findFirst({ where: { requestId: id, batherId: b.session.userId, status: { in: ["pending", "accepted"] } }, select: { request: { select: { clientId: true } } } });
  if (!offer) return NextResponse.json({ error: "offer_first" }, { status: 409, headers: noStore });
  const t = await batherThread(id, offer.request.clientId, b.session.userId);
  if (!t) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json({ threadId: t }, { headers: noStore });
}

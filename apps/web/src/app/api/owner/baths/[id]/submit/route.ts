import { NextResponse } from "next/server";
import { prisma } from "@gvidon/db";
import { clientIp, hashIp } from "@/server/crypto";
import { noStore } from "@/server/http";
import { bathView, ownedBath, requireOwner } from "@/server/owner";
import { audit } from "@/server/staff";

/** «Отправить на модерацию»: только если заполнено всё обязательное. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const bath = await ownedBath(owner.session.userId, (await params).id);
  if (!bath) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStore });
  if (!["draft", "rejected"].includes(bath.status)) {
    return NextResponse.json({ error: "wrong_status", status: bath.status }, { status: 409, headers: noStore });
  }
  const view = await bathView(bath);
  if (view.missing.length) return NextResponse.json({ error: "incomplete", missing: view.missing }, { status: 422, headers: noStore });

  const moved = await prisma.bath.updateMany({
    where: { id: bath.id, status: { in: ["draft", "rejected"] } },
    data: { status: "moderation", submittedAt: new Date(), moderationNote: null },
  });
  if (moved.count === 0) return NextResponse.json({ error: "wrong_status" }, { status: 409, headers: noStore });
  await audit(owner.session.userId, "bath.submit", hashIp(clientIp(req.headers)), {}, { type: "bath", id: bath.id });
  return NextResponse.json({ ok: true, status: "moderation" }, { headers: noStore });
}
